import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from './environment';

export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'blocked';

export interface TaskItem {
  id: number;
  meeting_id: number;
  title: string;
  description: string;
  owner: string;
  due_date: string;
  priority: 'low' | 'medium' | 'high';
  status: TaskStatus;
  source_quote: string;
  confidence: number;
}

export interface MeetingItem {
  id: number;
  title: string;
  participants: string;
  meeting_date: string;
  summary: string;
  decisions: string[];
  topics: string[];
  followups: string[];
  risks: string[];
  created_at: string;
  tasks: TaskItem[];
  task_count: number;
  completed_count: number;
  transcript?: string;
}

export interface ReportSummary {
  total_meetings: number;
  total_tasks: number;
  completed_tasks: number;
  open_tasks: number;
  overdue_tasks: number;
  completion_rate: number;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) { }

  private headers(): HttpHeaders {
    const token = sessionStorage.getItem('meeting-app-token') || '';
    return new HttpHeaders(token ? { 'X-App-Token': token } : {});
  }

  health(): Observable<{ status: string }> {
    return this.http.get<{ status: string }>(`${this.baseUrl}/health`);
  }

  meetings(): Observable<MeetingItem[]> {
    return this.http.get<MeetingItem[]>(`${this.baseUrl}/api/meetings`, { headers: this.headers() });
  }

  tasks(): Observable<TaskItem[]> {
    return this.http.get<TaskItem[]>(`${this.baseUrl}/api/tasks`, { headers: this.headers() });
  }

  report(): Observable<ReportSummary> {
    return this.http.get<ReportSummary>(`${this.baseUrl}/api/reports/summary`, { headers: this.headers() });
  }

  createFromTranscript(payload: { title: string; meeting_date: string; participants: string; transcript: string }): Observable<MeetingItem> {
    return this.http.post<MeetingItem>(`${this.baseUrl}/api/meetings/transcript`, payload, { headers: this.headers() });
  }

  createFromAudio(form: FormData): Observable<MeetingItem> {
    return this.http.post<MeetingItem>(`${this.baseUrl}/api/meetings/audio`, form, { headers: this.headers() });
  }

  updateTask(taskId: number, status: TaskStatus): Observable<TaskItem> {
    return this.http.patch<TaskItem>(`${this.baseUrl}/api/tasks/${taskId}`, { status }, { headers: this.headers() });
  }

  exportUrl(): string {
    return `${this.baseUrl}/api/reports/export.csv`;
  }

  exportHeaders(): HttpHeaders {
    return this.headers();
  }
}
