"use client";

import { useActionState, useState } from "react";
import { createReport } from "@/app/actions/community";
import { REPORT_REASONS } from "@/lib/types";

type Props = {
  reportedUserId: string;
  productId?: string | null;
  orderId?: string;
  reasons: string[];
  label?: string;
};

// Módulo 6: formulario de reporte para comprador o vendedor.
export default function ReportForm({ reportedUserId, productId, orderId, reasons, label = "Reportar" }: Props) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createReport, undefined);

  if (state?.ok) return <p className="text-xs text-muted">{state.ok}</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-link text-muted">
        {label}
      </button>
    );

  return (
    <form action={action} className="space-y-4 border border-line p-4">
      <input type="hidden" name="reported_user_id" value={reportedUserId} />
      {productId && <input type="hidden" name="product_id" value={productId} />}
      {orderId && <input type="hidden" name="order_id" value={orderId} />}
      <div>
        <label className="label">Motivo</label>
        <select name="reason" className="field" required>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {REPORT_REASONS[r]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Describe lo que pasó</label>
        <textarea name="description" rows={3} required className="field resize-none" />
      </div>
      {state?.error && <p className="text-xs text-red-700">{state.error}</p>}
      <div className="flex gap-2">
        <button disabled={pending} className="btn px-4 py-2">Enviar reporte</button>
        <button type="button" onClick={() => setOpen(false)} className="btn-outline px-4 py-2">Cancelar</button>
      </div>
    </form>
  );
}
