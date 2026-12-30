import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  pageSizeOptions?: number[];
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [15, 25, 50],
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  return (
    <div className="pagination-bar">
      <div className="flex-row" style={{ gap: 10 }}>
        <span className="mono tnum text-muted" style={{ fontSize: 12 }}>
          {total === 0 ? '0 data' : `${start}–${end} dari ${total}`}
        </span>
        <select
          className="input mono tnum pagination-select"
          aria-label="Jumlah baris per halaman"
          value={pageSize}
          onChange={(e) => {
            onPageSizeChange(Number(e.target.value));
            onPageChange(1);
          }}
        >
          {pageSizeOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt} / hal
            </option>
          ))}
        </select>
      </div>

      <div className="flex-row" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn btn-surface btn-sm"
          disabled={safePage <= 1}
          aria-label="Halaman sebelumnya"
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft size={14} strokeWidth={1.5} />
          <span>Sebelumnya</span>
        </button>
        <span className="mono tnum text-secondary" style={{ fontSize: 12, padding: '0 6px' }}>
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          className="btn btn-surface btn-sm"
          disabled={safePage >= totalPages}
          aria-label="Halaman berikutnya"
          onClick={() => onPageChange(safePage + 1)}
        >
          <span>Berikutnya</span>
          <ChevronRight size={14} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
};
