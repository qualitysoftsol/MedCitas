import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_COMENTARIO, useCalificarCita } from "@/lib/hooks/useResenas";
import { EstrellasInput } from "./Estrellas";

export interface CitaPorCalificar {
  appointmentId: string;
  ipsNombre: string;
  /** "Evaluación médica ocupacional · 12 de noviembre de 2026" */
  detalle: string;
}

/** Califica a la IPS por una cita atendida: estrellas y comentario opcional. */
export function CalificarDialog({
  cita,
  onClose,
}: {
  cita: CitaPorCalificar | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!cita} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {cita && <Formulario key={cita.appointmentId} cita={cita} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ cita, onClose }: { cita: CitaPorCalificar; onClose: () => void }) {
  const calificar = useCalificarCita();
  const [estrellas, setEstrellas] = useState(0);
  const [comentario, setComentario] = useState("");
  const [enviado, setEnviado] = useState(false);

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setEnviado(true);
    if (estrellas === 0) return;
    calificar.mutate(
      { appointmentId: cita.appointmentId, estrellas, comentario },
      {
        onSuccess: () => {
          toast.success("Gracias por tu calificación");
          onClose();
        },
        onError: (err) => {
          // P0001: mensaje escrito por calificar_cita (p. ej. "Ya calificaste esta cita.").
          const propio = (err as { code?: string }).code === "P0001";
          toast.error("No pudimos guardar tu calificación", {
            description: propio ? err.message : "Revisa tu conexión e inténtalo de nuevo.",
          });
        },
      },
    );
  };

  return (
    <form onSubmit={enviar} className="space-y-5">
      <DialogHeader className="text-left">
        <DialogTitle>Calificar a {cita.ipsNombre}</DialogTitle>
        <DialogDescription>{cita.detalle}</DialogDescription>
      </DialogHeader>

      <div>
        <EstrellasInput valor={estrellas} onChange={setEstrellas} disabled={calificar.isPending} />
        {enviado && estrellas === 0 && (
          <p role="alert" className="mt-1.5 text-[13px] text-danger-foreground">
            Elige de 1 a 5 estrellas.
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="resena-comentario">Comentario (opcional)</Label>
        <Textarea
          id="resena-comentario"
          rows={4}
          maxLength={MAX_COMENTARIO}
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          disabled={calificar.isPending}
          placeholder="Cuenta cómo fue la atención, la puntualidad o las instalaciones."
          aria-describedby="resena-ayuda"
        />
        <p id="resena-ayuda" className="text-xs text-muted-foreground">
          {comentario.length}/{MAX_COMENTARIO} · Se publica sin tu nombre y no se puede cambiar
          después. No escribas datos personales ni de salud.
        </p>
      </div>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={calificar.isPending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={calificar.isPending}>
          {calificar.isPending && <Loader2 className="animate-spin" />} Enviar calificación
        </Button>
      </DialogFooter>
    </form>
  );
}
