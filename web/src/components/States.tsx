import { CloudOff } from 'lucide-react';

export function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-live="polite">
      <span className="sr-only">กำลังโหลดข้อมูล…</span>
      <div className="sk sk-title" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="sk sk-row" />
      ))}
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="card error" role="alert">
      <CloudOff size={32} aria-hidden="true" />
      <h2>โหลดข้อมูลไม่สำเร็จ</h2>
      <p>ตอนนี้ยังดึงตารางคะแนนไม่ได้ ลองใหม่อีกครั้ง หรือกลับมาดูภายหลังนะ</p>
      <button type="button" className="btn" onClick={onRetry}>
        ลองใหม่
      </button>
    </div>
  );
}
