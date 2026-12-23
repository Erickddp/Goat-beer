"use client";

import Dialog from "@/components/ui/Dialog";
import { CloseIcon } from "@/components/ui/Icons";
import { useT } from "@/lib/i18n/client";
import { ReviewForm, type ReviewOption } from "./ReviewForm";

/** Formulario abierto del home, en una ventana que se desplaza por dentro en celular. */
export default function ReviewDialog({
  open,
  onClose,
  beers,
  initialRating = 0,
}: {
  open: boolean;
  onClose: () => void;
  beers: ReviewOption[];
  /** Estrellas que la persona ya tocó en la invitación. Cambiarlas reinicia el formulario. */
  initialRating?: number;
}) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} labelledBy="review-form-title" variant="modal">
      <div className="relative rounded-xl bg-stout shadow-gold-lg">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.checkout.close}
          className="absolute right-3 top-3 z-10 grid size-11 cursor-pointer place-items-center rounded-full bg-stout text-foam-muted transition-colors hover:text-foam"
        >
          <CloseIcon className="size-5" />
        </button>
        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-6 sm:p-8">
          <ReviewForm key={initialRating} endpoint="/api/reviews" optionField="beerId" options={beers} initialRating={initialRating} />
        </div>
      </div>
    </Dialog>
  );
}
