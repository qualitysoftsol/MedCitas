import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAppointments, useSolicitantes } from "@/lib/hooks/useAppointments";
import { SolicitanteTag } from "@/components/app/SolicitanteTag";
import {
  useResultados,
  useAddResultado,
  useResultadoPdfUrl,
  diagnosticoDe,
  type ResultadoConDetalle,
} from "@/lib/hooks/useResultados";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { FilePenLine } from "lucide-react";
import { formatTimestamp, hoyISO } from "@/lib/format";
import { CorregirResultadoDialog } from "@/components/app/CorregirResultadoDialog";

export const Route = createFileRoute("/app/ips/resultados")({
  component: IpsResultados,
});

function ResultadoPdfLink({ path }: { path: string }) {
  const { data: signedUrl, isLoading } = useResultadoPdfUrl(path);
  if (isLoading) return <span className="text-xs text-muted-foreground">Cargando...</span>;
  if (!signedUrl) return null;
  return (
    <a
      href={signedUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs text-primary underline"
    >
      Ver PDF ↗
    </a>
  );
}

function IpsResultados() {
  const { profile } = useAuth();
  const { data: appointments = [] } = useAppointments(profile?.id, "ips");
  const { data: atendidas = [] } = useResultados(profile?.id, "ips");
  const { data: solicitantes, isLoading: solLoading } = useSolicitantes(!!profile);
  // Nombre de quien solicitó la cita: la empresa, o "Particular".
  const nombreSolicitante = (id: string) => {
    const s = solicitantes?.get(id);
    return !s ? "" : s.role === "particular" ? "Particular" : s.nombre;
  };
  const addResultado = useAddResultado();
  const [corregir, setCorregir] = useState<ResultadoConDetalle | null>(null);

  // Citas del día o anteriores sin resultado: la base de datos no deja cargar el
  // de una cita futura (migración 030).
  const hoy = hoyISO();
  const conResultado = new Set(atendidas.map((r) => r.appointment_id));
  const pendientes = appointments.filter(
    (a) =>
      (a.estado === "agendada" || a.estado === "atendida") &&
      a.fecha <= hoy &&
      !conResultado.has(a.id),
  );

  const [open, setOpen] = useState(false);
  const [apptId, setApptId] = useState<string>("");
  const [diagnostico, setDiagnostico] = useState("");
  const [apto, setApto] = useState<"apto" | "apto_restricciones" | "no_apto">("apto");
  const [obs, setObs] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setApptId("");
    setDiagnostico("");
    setObs("");
    setApto("apto");
    setPdfFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // En las citas de Empresa, la empresa ve el PDF y las restricciones, no el diagnóstico.
  const citaElegida = appointments.find((a) => a.id === apptId);
  const deEmpresa =
    !!citaElegida && solicitantes?.get(citaElegida.solicitante_id)?.role === "empresa";

  const submit = () => {
    const appt = citaElegida;
    if (!appt) return toast.error("Selecciona una cita");
    if (!diagnostico.trim()) return toast.error("Diagnóstico requerido");
    if (apto === "apto_restricciones" && !obs.trim())
      return toast.error("Escribe las restricciones y recomendaciones");
    if (!pdfFile) return toast.error("El PDF del resultado es obligatorio");

    addResultado.mutate(
      {
        appointment_id: appt.id,
        ips_id: appt.ips_id,
        diagnostico,
        apto,
        observaciones: obs,
        pdfFile,
      },
      {
        onSuccess: () => {
          toast.success("Resultado cargado");
          setOpen(false);
          resetForm();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Citas pendientes de resultado</CardTitle>
            <Dialog
              open={open}
              onOpenChange={(v) => {
                setOpen(v);
                if (!v) resetForm();
              }}
            >
              <DialogTrigger asChild>
                <Button>Cargar resultado</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Nuevo resultado</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label>Cita</Label>
                    <Select value={apptId} onValueChange={setApptId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona una cita" />
                      </SelectTrigger>
                      <SelectContent>
                        {pendientes.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.fecha} {a.hora} · {a.empleado_nombre} ({a.empleado_cedula})
                            {nombreSolicitante(a.solicitante_id) &&
                              ` · ${nombreSolicitante(a.solicitante_id)}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="res-diagnostico">Diagnóstico</Label>
                    <Textarea
                      id="res-diagnostico"
                      value={diagnostico}
                      onChange={(e) => setDiagnostico(e.target.value)}
                      aria-describedby="res-diagnostico-ayuda"
                    />
                    <p id="res-diagnostico-ayuda" className="mt-1 text-xs text-muted-foreground">
                      {deEmpresa
                        ? "Reservado: la empresa no lo ve. Solo lo ven tu IPS y MedCitas."
                        : "Lo ve el paciente."}
                    </p>
                  </div>
                  <div>
                    <Label>Aptitud</Label>
                    <Select value={apto} onValueChange={(v) => setApto(v as typeof apto)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="apto">Apto</SelectItem>
                        <SelectItem value="apto_restricciones">Apto con restricciones</SelectItem>
                        <SelectItem value="no_apto">No apto</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="res-restricciones">
                      Restricciones y recomendaciones
                      {apto === "apto_restricciones" && (
                        <span className="text-destructive"> *</span>
                      )}
                    </Label>
                    <Textarea
                      id="res-restricciones"
                      value={obs}
                      onChange={(e) => setObs(e.target.value)}
                      aria-describedby="res-restricciones-ayuda"
                    />
                    <p id="res-restricciones-ayuda" className="mt-1 text-xs text-muted-foreground">
                      {deEmpresa ? "La empresa las ve." : "Las ve el paciente."}
                    </p>
                  </div>
                  <div>
                    <Label>
                      {deEmpresa ? "Certificado de aptitud (PDF)" : "Resultado (PDF)"}{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    {deEmpresa && (
                      <p className="text-xs text-muted-foreground">
                        La empresa lo ve. Sube solo el certificado, sin la historia clínica.
                      </p>
                    )}
                    <div className="mt-1">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        className="block w-full text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                        onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                      />
                      {pdfFile && (
                        <p className="text-xs text-muted-foreground mt-1">{pdfFile.name}</p>
                      )}
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={submit} disabled={addResultado.isPending}>
                    {addResultado.isPending ? "Guardando..." : "Guardar"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {pendientes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay citas pendientes.</p>
          ) : (
            <ul className="divide-y">
              {pendientes.map((a) => (
                <li key={a.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <b>{a.empleado_nombre}</b> · {a.fecha} {a.hora} · {a.servicio}
                    </span>
                    <SolicitanteTag
                      solicitante={solicitantes?.get(a.solicitante_id)}
                      loading={solLoading}
                      className="text-sm"
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Resultados cargados</CardTitle>
        </CardHeader>
        <CardContent>
          {atendidas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin resultados aún.</p>
          ) : (
            <ul className="divide-y">
              {atendidas.map((r: ResultadoConDetalle) => (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {r.empleado_nombre} · {r.empleado_cedula}
                    </span>
                    <div className="flex items-center gap-2">
                      <SolicitanteTag
                        solicitante={solicitantes?.get(r.solicitante_id)}
                        loading={solLoading}
                        className="text-sm"
                      />
                      <Button size="sm" variant="outline" onClick={() => setCorregir(r)}>
                        <FilePenLine /> Corregir
                      </Button>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {r.fecha} — Aptitud: {r.apto.replace("_", " ")}
                  </div>
                  {r.corregido_at && (
                    <div className="mt-1 text-xs text-warning-foreground">
                      Corregido el {formatTimestamp(r.corregido_at)} (versión {r.version})
                      {r.motivo_correccion && `. Motivo: ${r.motivo_correccion}`}
                    </div>
                  )}
                  {diagnosticoDe(r) && <div className="text-sm mt-1">{diagnosticoDe(r)}</div>}
                  {r.observaciones && (
                    <div className="text-xs text-muted-foreground mt-1">
                      Restricciones y recomendaciones: {r.observaciones}
                    </div>
                  )}
                  {r.pdf_url && (
                    <div className="mt-1">
                      <ResultadoPdfLink path={r.pdf_url} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <CorregirResultadoDialog
        resultado={corregir}
        deEmpresa={!!corregir && solicitantes?.get(corregir.solicitante_id)?.role === "empresa"}
        onOpenChange={(o) => !o && setCorregir(null)}
      />
    </div>
  );
}
