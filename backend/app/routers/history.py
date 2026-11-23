from __future__ import annotations
from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, func, desc
from fastapi import HTTPException
from sqlalchemy.orm import Session
from ..models import JobCard, DepartmentLog, DepartmentEnum, get_db
from ..schemas import JobCardOut, _out

router = APIRouter(prefix="/api/history", tags=["history"])

TZ_OFFSET = timedelta(hours=5, minutes=30)  # Sri Lanka UTC+5:30


@router.get("", response_model=dict)
def get_history(
    db:         Session  = Depends(get_db),
    date:       Optional[str] = Query(None, description="YYYY-MM-DD"),
    date_from:  Optional[str] = Query(None),
    date_to:    Optional[str] = Query(None),
    search:     Optional[str] = Query(None, description="job_no / customer / couple_name"),
    machine:    Optional[str] = Query(None, description="GREEN_2 / GREEN_3/EPSON"),
    album_type: Optional[str] = Query(None, description="NORMAL / STORY / REBIND"),
    page:       int = Query(1, ge=1),
    page_size:  int = Query(20, ge=1, le=100),
):
    q = db.query(JobCard).filter(JobCard.is_fully_completed == True)  # noqa

    # ── Date filters ──────────────────────────────────────────────
    if date:
        day_start = datetime.strptime(date, "%Y-%m-%d") - TZ_OFFSET
        day_end   = day_start + timedelta(days=1)
        q = q.filter(JobCard.completed_at >= day_start, JobCard.completed_at < day_end)

    elif date_from or date_to:
        if date_from:
            q = q.filter(
                JobCard.updated_at >= datetime.strptime(date_from, "%Y-%m-%d") - TZ_OFFSET
            )
        if date_to:
            q = q.filter(
                JobCard.updated_at < datetime.strptime(date_to, "%Y-%m-%d") + timedelta(days=1) - TZ_OFFSET
            )
        # ── Machine filter ───────────────────────────────────────────
    if machine:
        q = q.filter(
            db.query(DepartmentLog.id)
              .filter(
                  DepartmentLog.job_id     == JobCard.id,
                  DepartmentLog.department == DepartmentEnum.PRINTING,
                  DepartmentLog.machine    == machine.strip().upper(),
              )
              .exists()
        )

    if album_type:
        q = q.filter(JobCard.album_type == album_type.strip().upper())

    # ── Search filter ─────────────────────────────────────────────
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(or_(
            JobCard.job_no.ilike(term),
            JobCard.customer.ilike(term),
            JobCard.couple_name.ilike(term),
        ))

    total = q.count()
    jobs = (
        q.order_by(desc(JobCard.updated_at))
         .offset((page - 1) * page_size)
         .limit(page_size)
         .all()
    )
    return {
        "total":     total,
        "page":      page,
        "page_size": page_size,
        "pages":     max(1, -(-total // page_size)),
        "jobs":      [_out(j, db).model_dump() for j in jobs],
    }


@router.get("/dates-with-completions")
def dates_with_completions(
    db:    Session = Depends(get_db),
    year:  int = Query(...),
    month: int = Query(...),
):
    # Shift the month window by TZ_OFFSET so calendar dots
    # reflect Sri Lanka dates, not UTC dates
    start = datetime(year, month, 1) - TZ_OFFSET
    end   = (datetime(year + 1, 1, 1) if month == 12 else datetime(year, month + 1, 1)) - TZ_OFFSET

    rows = (
        db.query(
            JobCard.updated_at,
            func.count(JobCard.id).label("cnt"),
        )
        .filter(
            JobCard.is_fully_completed == True,  # noqa
            JobCard.updated_at >= start,
            JobCard.updated_at <  end,
        )
        .group_by(JobCard.updated_at)
        .all()
    )

    # Convert each UTC timestamp → LK local date → extract day
    day_counts: dict[str, int] = {}
    for r in rows:
        lk_date = r.updated_at + TZ_OFFSET          # shift UTC → LK time
        day_key = str(lk_date.day)
        day_counts[day_key] = day_counts.get(day_key, 0) + r.cnt

    return day_counts

# ── Customer monthly report ───────────────────────────────────────────
def _month_range(year: int, month: int):
    start = datetime(year, month, 1) - TZ_OFFSET
    end = (
        datetime(year + 1, 1, 1) if month == 12 else datetime(year, month + 1, 1)
    ) - TZ_OFFSET
    return start, end


@router.get("/customers")
def history_customers(db: Session = Depends(get_db)):
    """All customer names ever used (for the search suggestions)."""
    rows = db.query(JobCard.customer).distinct().all()
    names = sorted({r[0].strip() for r in rows if r[0] and r[0].strip()})
    return {"names": names}


@router.get("/customer-month")
def customer_month(
    customer: str = Query(..., min_length=1),
    year: int = Query(...),
    month: int = Query(..., ge=1, le=12),
    basis: str = Query("PRINTED", description="PRINTED / ENTERED / COMPLETED"),
    exact: bool = Query(False, description="exact name match instead of 'contains'"),
    db: Session = Depends(get_db),
):
    start, end = _month_range(year, month)
    basis = basis.strip().upper()
    term = customer.strip()

    if basis == "PRINTED":                      # date the printing stage finished
        date_col = DepartmentLog.exited_at
        q = (
            db.query(JobCard, date_col)
            .join(DepartmentLog, DepartmentLog.job_id == JobCard.id)
            .filter(
                DepartmentLog.department == DepartmentEnum.PRINTING,
                date_col.isnot(None),
            )
        )
    elif basis == "ENTERED":                    # date the job card was created
        date_col = JobCard.created_at
        q = db.query(JobCard, date_col)
    elif basis == "COMPLETED":                  # date the whole job finished
        date_col = JobCard.completed_at
        q = db.query(JobCard, date_col).filter(JobCard.is_fully_completed == True)  # noqa
    else:
        raise HTTPException(400, "basis must be PRINTED, ENTERED or COMPLETED")

    q = q.filter(date_col >= start, date_col < end)

    if exact:
        q = q.filter(func.lower(func.trim(JobCard.customer)) == term.lower())
    else:
        q = q.filter(JobCard.customer.ilike(f"%{term}%"))

    rows = q.order_by(desc(date_col)).all()

    seen, items = set(), []
    by_type = {"NORMAL": 0, "STORY": 0, "REBIND": 0}
    by_customer: dict[str, int] = {}

    for job, dt in rows:
        if job.id in seen:          # a job can never be counted twice
            continue
        seen.add(job.id)
        at = job.album_type if job.album_type in ("STORY", "REBIND") else "NORMAL"
        by_type[at] += 1
        by_customer[job.customer] = by_customer.get(job.customer, 0) + 1
        items.append({
            "id": job.id,
            "date": dt.isoformat() if dt else None,
            "job_no": job.job_no,
            "customer": job.customer,
            "couple_name": job.couple_name,
            "album_type": at,
            "print_size": job.print_size,
            "print_pages": job.print_pages,
        })

    return {
        "customer": term,
        "year": year,
        "month": month,
        "basis": basis,
        "total": len(items),
        "total_excl_rebind": len(items) - by_type["REBIND"],
        "by_type": by_type,
        "by_customer": [
            {"customer": k, "count": v}
            for k, v in sorted(by_customer.items(), key=lambda x: -x[1])
        ],
        "items": items,
    }