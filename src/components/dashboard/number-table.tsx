import type { ReactNode } from "react";
import { TableShell } from "@/components/ui";

export type NumberRow = { key: string; name: ReactNode; cells: ReactNode[] };

/** Bảng số liệu: đủ cột từ 768px và khi in, trên điện thoại đổi thành tên kèm các cặp nhãn và số. */
export function NumberTable({ label, nameLabel, columns, rows, total }: {
  label: string;
  nameLabel: string;
  columns: string[];
  rows: NumberRow[];
  total?: NumberRow;
}) {
  const all = total ? [...rows, total] : rows;
  return (
    <>
      <TableShell label={label} wrapperClassName="hidden md:block print:block">
        <thead>
          <tr>
            <th scope="col">{nameLabel}</th>
            {columns.map(c => <th key={c} scope="col" className="text-right">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {all.map(row => (
            <tr key={row.key} className={row === total ? "font-semibold" : undefined}>
              <th scope="row" className="font-medium!">{row.name}</th>
              {row.cells.map((cell, i) => <td key={columns[i]} className="text-right">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </TableShell>
      <ul className="ui-list md:hidden print:hidden">
        {all.map(row => (
          <li key={row.key} className="grid gap-1.5 py-3">
            <p className="font-semibold wrap-anywhere">{row.name}</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {row.cells.map((cell, i) => cell !== "" && (
                <div key={columns[i]} className="flex items-baseline justify-between gap-2 last:odd:col-span-2">
                  <dt className="text-meta text-muted">{columns[i]}</dt>
                  <dd className="text-right font-medium">{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
