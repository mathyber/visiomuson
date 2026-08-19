import { useT } from '../i18n/index.js';

type AdminPaginationProps = {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
};

export default function AdminPagination({ page, pageCount, onChange }: AdminPaginationProps) {
  const { t } = useT();

  if (pageCount <= 1) return null;

  return (
    <div className="admin-pagination">
      <button className="btn" disabled={page === 0} onClick={() => onChange(page - 1)}>
        {t('adminPaginationPrev')}
      </button>
      <span>
        {t('adminPaginationPageOf').replace('{page}', String(page + 1)).replace('{total}', String(pageCount))}
      </span>
      <button className="btn" disabled={page >= pageCount - 1} onClick={() => onChange(page + 1)}>
        {t('adminPaginationNext')}
      </button>
    </div>
  );
}
