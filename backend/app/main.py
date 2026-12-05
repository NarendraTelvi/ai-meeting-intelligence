from __future__ import annotations

import csv
import hmac
import io
import json
import os
from dotenv import load_dotenv
load_dotenv()
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from .analysis_graph import analyze_meeting
from .database import Meeting, Task, get_db, init_db

MAX_AUDIO_BYTES = 15 * 1024 * 1024
ALLOWED_AUDIO_TYPES = {"audio/webm", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/m4a", "audio/aac", "audio/flac"}

app = FastAPI(title="AI Meeting Intelligence API", version="1.0.0", description="Multi-agent meeting analysis and action tracking")
origins = [x.strip() for x in os.getenv("FRONTEND_ORIGIN", "http://localhost:4200,http://127.0.0.1:4200").split(",") if x.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "X-App-Token"],
)


def require_app_token(x_app_token: str | None = Header(default=None)):
    expected = os.getenv("APP_ACCESS_TOKEN", "")
    if expected and not hmac.compare_digest(expected, x_app_token or ""):
        raise HTTPException(status_code=401, detail="Enter the dashboard access password.")


api = APIRouter(prefix="/api", dependencies=[Depends(require_app_token)])


class TranscriptRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    meeting_date: str = ""
    participants: str = ""
    transcript: str = Field(min_length=20, max_length=45000)


class TaskStatusUpdate(BaseModel):
    status: Literal["pending", "in_progress", "completed", "blocked"]


def _json_list(value: str) -> list:
    try:
        parsed = json.loads(value or "[]")
        return parsed if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        return []


def _task_dict(task: Task) -> dict:
    return {
        "id": task.id,
        "meeting_id": task.meeting_id,
        "title": task.title,
        "description": task.description,
        "owner": task.owner,
        "due_date": task.due_date,
        "priority": task.priority,
        "status": task.status,
        "source_quote": task.source_quote,
        "confidence": task.confidence,
    }


def _meeting_dict(meeting: Meeting, db: Session, include_transcript: bool = False) -> dict:
    tasks = db.query(Task).filter(Task.meeting_id == meeting.id).order_by(Task.id.asc()).all()
    result = {
        "id": meeting.id,
        "title": meeting.title,
        "participants": meeting.participants,
        "meeting_date": meeting.meeting_date,
        "summary": meeting.summary,
        "decisions": _json_list(meeting.decisions_json),
        "topics": _json_list(meeting.topics_json),
        "followups": _json_list(meeting.followups_json),
        "risks": _json_list(meeting.risks_json),
        "created_at": meeting.created_at.isoformat() if meeting.created_at else "",
        "tasks": [_task_dict(task) for task in tasks],
        "task_count": len(tasks),
        "completed_count": sum(1 for task in tasks if task.status == "completed"),
    }
    if include_transcript:
        result["transcript"] = meeting.transcript
    return result


def _persist_analysis(db: Session, title: str, meeting_date: str, participants: str, result: dict) -> dict:
    transcript = str(result.get("transcript", ""))
    meeting = Meeting(
        title=title.strip(),
        meeting_date=meeting_date or date.today().isoformat(),
        participants=participants.strip(),
        transcript=transcript,
        summary=str(result.get("summary", "")),
        decisions_json=json.dumps(result.get("decisions", []), ensure_ascii=False),
        topics_json=json.dumps(result.get("topics", []), ensure_ascii=False),
        followups_json=json.dumps(result.get("followups", []), ensure_ascii=False),
        risks_json=json.dumps(result.get("risks", []), ensure_ascii=False),
    )
    db.add(meeting)
    db.flush()

    for item in result.get("tasks", []) or []:
        if not isinstance(item, dict) or not str(item.get("title", "")).strip():
            continue
        priority = str(item.get("priority", "medium")).lower()
        if priority not in {"high", "medium", "low"}:
            priority = "medium"
        try:
            confidence = max(0.0, min(1.0, float(item.get("confidence", 0.7))))
        except (ValueError, TypeError):
            confidence = 0.7
        db.add(Task(
            meeting_id=meeting.id,
            title=str(item.get("title", ""))[:300],
            description=str(item.get("description", "")),
            owner=str(item.get("owner", "Unassigned"))[:120] or "Unassigned",
            due_date=str(item.get("due_date", ""))[:30],
            priority=priority,
            source_quote=str(item.get("source_quote", "")),
            confidence=confidence,
        ))
    db.commit()
    db.refresh(meeting)
    return _meeting_dict(meeting, db, include_transcript=True)


@app.on_event("startup")
def on_startup():
    init_db()


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-meeting-intelligence-api"}


@api.get("/meetings")
def list_meetings(db: Session = Depends(get_db)):
    meetings = db.query(Meeting).order_by(Meeting.created_at.desc()).limit(100).all()
    return [_meeting_dict(meeting, db) for meeting in meetings]


@api.get("/meetings/{meeting_id}")
def get_meeting(meeting_id: int, db: Session = Depends(get_db)):
    meeting = db.query(Meeting).filter(Meeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    return _meeting_dict(meeting, db, include_transcript=True)


@api.post("/meetings/transcript")
async def create_from_transcript(payload: TranscriptRequest, db: Session = Depends(get_db)):
    try:
        result = await run_in_threadpool(
            analyze_meeting,
            title=payload.title,
            meeting_date=payload.meeting_date,
            participants=payload.participants,
            transcript=payload.transcript,
        )
        return _persist_analysis(db, payload.title, payload.meeting_date, payload.participants, result)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Meeting analysis failed: {exc}") from exc


@api.post("/meetings/audio")
async def create_from_audio(
    title: str = Form(...),
    meeting_date: str = Form(default=""),
    participants: str = Form(default=""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    mime_type = (file.content_type or "application/octet-stream").split(";")[0].strip().lower()
    if mime_type not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=415, detail="Upload MP3, WAV, M4A, AAC, FLAC or WebM audio.")
    content = await file.read(MAX_AUDIO_BYTES + 1)
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file must be 15 MB or smaller on this free-tier demo.")
    try:
        result = await run_in_threadpool(
            analyze_meeting,
            title=title,
            meeting_date=meeting_date,
            participants=participants,
            audio_bytes=content,
            mime_type=mime_type,
        )
        return _persist_analysis(db, title, meeting_date, participants, result)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Audio processing failed: {exc}") from exc
    finally:
        await file.close()


@api.get("/tasks")
def list_tasks(status: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Task).order_by(Task.id.desc())
    if status in {"pending", "in_progress", "completed", "blocked"}:
        query = query.filter(Task.status == status)
    return [_task_dict(task) for task in query.limit(300).all()]


@api.patch("/tasks/{task_id}")
def update_task(task_id: int, payload: TaskStatusUpdate, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    task.status = payload.status
    db.commit()
    db.refresh(task)
    return _task_dict(task)


@api.get("/reports/summary")
def report_summary(db: Session = Depends(get_db)):
    meetings = db.query(Meeting).count()
    tasks = db.query(Task).all()
    today = date.today().isoformat()
    completed = sum(1 for task in tasks if task.status == "completed")
    overdue = sum(1 for task in tasks if task.due_date and task.due_date < today and task.status != "completed")
    return {
        "total_meetings": meetings,
        "total_tasks": len(tasks),
        "completed_tasks": completed,
        "open_tasks": len(tasks) - completed,
        "overdue_tasks": overdue,
        "completion_rate": round((completed / len(tasks)) * 100) if tasks else 0,
    }


@api.get("/reports/export.csv")
def export_tasks_csv(db: Session = Depends(get_db)):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Meeting", "Task", "Owner", "Due date", "Priority", "Status", "Evidence"])
    tasks = db.query(Task).order_by(Task.id.asc()).all()
    for task in tasks:
        meeting = db.query(Meeting).filter(Meeting.id == task.meeting_id).first()
        writer.writerow([meeting.title if meeting else "", task.title, task.owner, task.due_date, task.priority, task.status, task.source_quote])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=meeting-action-items.csv"},
    )


app.include_router(api)
