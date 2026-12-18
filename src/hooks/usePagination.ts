import { useState } from 'react';

export function usePagination(initialPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const resetPage = () => setPage(1);

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  };

  return {
    page,
    pageSize,
    setPage,
    resetPage,
    setPageSize: handlePageSizeChange,
  };
}
