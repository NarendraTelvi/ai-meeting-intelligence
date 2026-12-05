import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { ApiService, MeetingItem, ReportSummary, TaskItem, TaskStatus } from './api.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit {
  activeView: 'overview' | 'meetings' | 'tasks' = 'overview';
  meetings: MeetingItem[] = [];
  tasks: TaskItem[] = [];
  report: ReportSummary = { total_meetings: 0, total_tasks: 0, completed_tasks: 0, open_tasks: 0, overdue_tasks: 0, completion_rate: 0 };
  selectedMeetingId: number | null = null;

  title = '';
  participants = '';
  meetingDate = new Date().toISOString().slice(0, 10);
  transcript = '';
  inputMode: 'transcript' | 'audio' = 'transcript';
  selectedFile: File | null = null;
  isRecording = false;
  recordingSupported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices;
  private recorder: MediaRecorder | null = null;
  private recordingStream: MediaStream | null = null;
  private recordingParts: BlobPart[] = [];

  loading = false;
  saving = false;
  errorMessage = '';
  successMessage = '';
  authRequired = false;
  accessPassword = '';
  taskFilter: 'all' | TaskStatus = 'all';

  constructor(private api: ApiService) { }

  ngOnInit(): void { this.loadAll(); }

  get selectedMeeting(): MeetingItem | undefined {
    return this.meetings.find(item => item.id === this.selectedMeetingId);
  }

  get visibleTasks(): TaskItem[] {
    return this.taskFilter === 'all' ? this.tasks : this.tasks.filter(task => task.status === this.taskFilter);
  }

  get recentMeetings(): MeetingItem[] { return this.meetings.slice(0, 4); }

  loadAll(): void {
    this.loading = true;
    this.errorMessage = '';
    forkJoin({ meetings: this.api.meetings(), tasks: this.api.tasks(), report: this.api.report() }).subscribe({
      next: result => {
        this.meetings = result.meetings;
        this.tasks = result.tasks;
        this.report = result.report;
        this.loading = false;
        this.authRequired = false;
        if (this.selectedMeetingId && !this.meetings.some(m => m.id === this.selectedMeetingId)) this.selectedMeetingId = null;
      },
      error: (error: HttpErrorResponse) => {
        this.loading = false;
        if (error.status === 401) { this.authRequired = true; this.errorMessage = 'Incorrect workspace password. Try again.'; }
        else this.errorMessage = this.errorFrom(error, 'Could not load dashboard data. Check that the API is running.');
      }
    });
  }

  unlock(): void {
    sessionStorage.setItem('meeting-app-token', this.accessPassword);
    this.errorMessage = '';
    this.loadAll();
  }

  setView(view: 'overview' | 'meetings' | 'tasks'): void {
    this.activeView = view;
    this.selectedMeetingId = null;
    this.errorMessage = '';
  }

  openMeeting(meeting: MeetingItem): void {
    this.selectedMeetingId = meeting.id;
    this.activeView = 'meetings';
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files?.[0] || null;
  }

  async startRecording(): Promise<void> {
    this.errorMessage = '';
    try {
      this.recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.recordingParts = [];
      this.recorder = new MediaRecorder(this.recordingStream);
      this.recorder.ondataavailable = event => { if (event.data.size) this.recordingParts.push(event.data); };
      this.recorder.onstop = () => {
        const blob = new Blob(this.recordingParts, { type: this.recorder?.mimeType || 'audio/webm' });
        this.selectedFile = new File([blob], `meeting-recording-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
        this.recordingStream?.getTracks().forEach(track => track.stop());
        this.recordingStream = null;
      };
      this.recorder.start();
      this.isRecording = true;
    } catch {
      this.errorMessage = 'Microphone access was not available. Use the audio file upload instead.';
    }
  }

  stopRecording(): void {
    if (this.recorder && this.isRecording) {
      this.recorder.stop();
      this.isRecording = false;
    }
  }

  submitMeeting(): void {
    this.errorMessage = '';
    this.successMessage = '';
    if (this.title.trim().length < 2) { this.errorMessage = 'Enter a meeting title.'; return; }
    this.saving = true;
    const request = this.inputMode === 'transcript'
      ? this.api.createFromTranscript({ title: this.title.trim(), meeting_date: this.meetingDate, participants: this.participants, transcript: this.transcript.trim() })
      : this.createAudioRequest();

    if (!request) { this.saving = false; this.errorMessage = 'Select or record an audio file first.'; return; }
    request.subscribe({
      next: meeting => {
        this.saving = false;
        this.successMessage = 'Meeting analyzed. Summary and action items are ready.';
        this.title = '';
        this.participants = '';
        this.transcript = '';
        this.selectedFile = null;
        this.selectedMeetingId = meeting.id;
        this.activeView = 'meetings';
        this.loadAll();
      },
      error: (error: HttpErrorResponse) => {
        this.saving = false;
        this.errorMessage = this.errorFrom(error, 'Meeting processing failed.');
        if (error.status === 401) this.authRequired = true;
      }
    });
  }

  private createAudioRequest() {
    if (!this.selectedFile) return null;
    const form = new FormData();
    form.append('title', this.title.trim());
    form.append('meeting_date', this.meetingDate);
    form.append('participants', this.participants);
    form.append('file', this.selectedFile);
    return this.api.createFromAudio(form);
  }

  changeTaskStatus(task: TaskItem, status: string): void {
    const valid = status as TaskStatus;
    const oldStatus = task.status;
    task.status = valid;
    this.api.updateTask(task.id, valid).subscribe({
      next: updated => {
        Object.assign(task, updated);
        this.loadReportOnly();
      },
      error: error => {
        task.status = oldStatus;
        this.errorMessage = this.errorFrom(error, 'Could not update task status.');
      }
    });
  }

  private loadReportOnly(): void {
    this.api.report().subscribe({ next: data => this.report = data });
  }

  exportCsv(): void {
    const token = sessionStorage.getItem('meeting-app-token') || '';
    fetch(this.api.exportUrl(), { headers: token ? { 'X-App-Token': token } : {} })
      .then(response => {
        if (!response.ok) throw new Error('Export failed.');
        return response.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'meeting-action-items.csv';
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => this.errorMessage = 'Could not export the task report.');
  }

  dueLabel(task: TaskItem): string {
    if (!task.due_date) return 'No due date';
    const due = new Date(`${task.due_date}T00:00:00`);
    return due.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  isOverdue(task: TaskItem): boolean {
    return !!task.due_date && task.due_date < new Date().toISOString().slice(0, 10) && task.status !== 'completed';
  }

  trackById(_: number, item: { id: number }): number { return item.id; }

  private errorFrom(error: HttpErrorResponse, fallback: string): string {
    const detail = error.error?.detail;
    return typeof detail === 'string' ? detail : fallback;
  }
}
