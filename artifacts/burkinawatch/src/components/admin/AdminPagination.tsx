import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface AdminPaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextPageSize: number) => void;
  pageSizeOptions?: number[];
  isLoading?: boolean;
  itemLabel?: string;
  testIdPrefix?: string;
}

export default function AdminPagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [25, 50, 100],
  isLoading = false,
  itemLabel = "entrée",
  testIdPrefix = "admin-pagination",
}: AdminPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, total);
  const pluralLabel = total > 1 ? `${itemLabel}s` : itemLabel;

  return (
    <div
      className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
      data-testid={`${testIdPrefix}-bar`}
    >
      <p className="text-xs text-muted-foreground" data-testid={`${testIdPrefix}-summary`}>
        {total === 0
          ? `0 ${itemLabel}`
          : `Affichage ${startItem}–${endItem} sur ${total} ${pluralLabel}`}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange && (
          <Select
            value={String(pageSize)}
            onValueChange={(value) => onPageSizeChange(Number(value))}
            disabled={isLoading}
          >
            <SelectTrigger
              className="h-8 w-28 text-xs"
              data-testid={`${testIdPrefix}-page-size`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size} / page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button
          variant="outline"
          size="sm"
          disabled={safePage <= 1 || isLoading}
          onClick={() => onPageChange(safePage - 1)}
          data-testid={`${testIdPrefix}-prev`}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Précédent
        </Button>

        <span
          className="px-2 text-xs font-medium text-muted-foreground"
          data-testid={`${testIdPrefix}-page-info`}
        >
          Page {safePage} / {totalPages}
        </span>

        <Button
          variant="outline"
          size="sm"
          disabled={safePage >= totalPages || isLoading}
          onClick={() => onPageChange(safePage + 1)}
          data-testid={`${testIdPrefix}-next`}
        >
          Suivant
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
