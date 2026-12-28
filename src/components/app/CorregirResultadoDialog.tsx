import { useEffect, useRef, useState } from "react";
import { FilePenLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "./FormField";
import {
  diagnosticoDe,
  useCorregirResultado,
  type ResultadoConDetalle,
} from "@/lib/hooks/useResultados";
import type { Resultado } from "@/lib/database.types";

/**
 * La IPS corrige un resultado ya cargado: cambia los datos y, si hace falta,
 * sube el PDF corregido. El motivo es obligatorio; la versión anterior queda
 * guardada y el solicitante recibe un aviso (migración 032).
 */
export function CorregirResultadoDialog({
  resultado: r,
  deEmpresa,
  onOpenChange,
}: {
  resultado: ResultadoConDetalle | null;
  /** La cita la pidió una Empresa: el diagnóstico es reservado. */
  deEmpresa: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const corregir = useCorregirResultado();
  const [diagnostico, setDiagnostico] = useState("");
  const [apto, setApto] = useState<Resultado["apto"]>("apto");
  const [obs, setObs] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  // Al abrir, el formulario parte de la versión actual.
  useEffect(() => {
    if (!r) return;
    setDiagnostico(diagnosticoDe(r));
    setApto(r.apto);
    setObs(r.observaciones ?? "");
    setMotivo("");
    setPdfFile(null);
    setErrores({});
    if (fileRef.current) fileRef.current.value = "";
  }, [r]);

  const guardar = () => {
    if (!r) return;
    const e: Record<string, string> = {};
    if (!diagnostico.trim()) e.diagnostico = "Escribe el diagnóstico.";
    if (apto === "apto_restricciones" && !obs.trim())
      e.obs = "Escribe las restricciones y recomendaciones.";
    if (!motivo.trim())
      e.motivo = "Escribe por qué corriges el resultado: lo recibe el solicitante.";
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    corregir.mutate(
      { resultado: r, diagnostico, apto, observaciones: obs, motivo, pdfFile },
      {
        onSuccess: () => {
          toast.success("Resultado corregido", {
            description: "Se guardó la versión anterior y se avisó al solicitante.",
          });
          onOpenChange(false);
        },
        onError: (err) =>
          toast.error("No se pudo corregir", {
            description: err instanceof Error ? err.message : undefined,
          }),
      },
    );
  };

  return (
    <Dialog open={!!r} onOpenChange={(o) => !corregir.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {r && (
          <>
            <DialogHeader>
              <DialogTitle>Corregir resultado</DialogTitle>
              <DialogDescription>
                {r.empleado_nombre} · {r.empleado_cedula}. La versión actual queda guardada en el
                historial y quien solicitó la cita recibe un aviso con el motivo.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <FormField
                id="corr-motivo"
                label="Motivo de la corrección"
                required
                error={errores.motivo}
              >
                <Textarea
                  value={motivo}
                  maxLength={500}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </FormField>
              <FormField
                id="corr-diagnostico"
                label="Diagnóstico"
                required
                error={errores.diagnostico}
                hint={
                  deEmpresa
                    ? "Reservado: la empresa no lo ve. Solo lo ven tu IPS y MedCitas."
                    : "Lo ve el paciente."
                }
              >
                <Textarea value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} />
              </FormField>
              <div className="space-y-1.5">
                <Label htmlFor="corr-apto" className="text-[13px] font-semibold">
                  Aptitud
                </Label>
                <Select value={apto} onValueChange={(v) => setApto(v as Resultado["apto"])}>
                  <SelectTrigger id="corr-apto">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="apto">Apto</SelectItem>
                    <SelectItem value="apto_restricciones">Apto con restricciones</SelectItem>
                    <SelectItem value="no_apto">No apto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <FormField
                id="corr-obs"
                label="Restricciones y recomendaciones"
                required={apto === "apto_restricciones"}
                error={errores.obs}
                hint={deEmpresa ? "La empresa las ve." : "Las ve el paciente."}
              >
                <Textarea value={obs} onChange={(e) => setObs(e.target.value)} />
              </FormField>
              <FormField
                id="corr-pdf"
                label={deEmpresa ? "Certificado corregido (PDF)" : "Resultado corregido (PDF)"}
                hint={
                  deEmpresa
                    ? "Opcional: si no subes uno, se conserva el actual. Solo el certificado, sin la historia clínica."
                    : "Opcional: si no subes uno, se conserva el actual."
                }
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="block w-full cursor-pointer text-sm text-muted-foreground file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
                  onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={corregir.isPending}
              >
                Volver
              </Button>
              <Button onClick={guardar} disabled={corregir.isPending}>
                {corregir.isPending ? <Loader2 className="animate-spin" /> : <FilePenLine />}
                Guardar corrección
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
