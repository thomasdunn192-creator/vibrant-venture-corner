import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  RotateCcw,
  MoreHorizontal,
  AlertTriangle,
  ShieldAlert,
  Plus,
  Trash2,
  Check,
  CircleAlert,
  ChevronDown,
  X,
  RefreshCw,
} from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";


import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { AppShell } from "@/components/app-shell";
import { PrinterSelector } from "@/components/printer-selector";
import { useAppSettingsContext } from "@/components/app-settings-provider";
import {
  FILAMENT_TYPES,
  FIELD_LIMITS,
  MAX_CUSTOM_FILAMENTS,
  CUSTOM_FILAMENT_NAME_MAX,
  analyticsFilamentLabel,
  filamentNeedsEnclosure,
  isBuiltInFilament,
  isModified,
  profileToValues,
  validateCustomFilamentName,
  validateFilamentValue,
  type CustomFilament,
  type FilamentType,
  type FilamentProfile,
  type FilamentValues,
} from "@/lib/filaments";
import { getPrinterById } from "@/lib/printers";
import { getProfile, type FilamentSyncMode } from "@/lib/settings";
import { getFilamentCapabilityWarnings, getTempOverrideWarning } from "@/lib/compatibility";
import { useTrackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";


export const Route = createFileRoute("/filament")({
  component: FilamentPage,
  head: () => ({
    meta: [
      { title: "Filament Settings — 3DPrintTune" },
      {
        name: "description",
        content:
          "Recommended per-printer, per-filament settings for PLA, PETG, ABS, ASA, TPU, and Nylon. Editable and resettable.",
      },
      { property: "og:title", content: "Filament Settings — 3DPrintTune" },
      {
        property: "og:description",
        content:
          "Recommended per-printer, per-filament settings for PLA, PETG, ABS, ASA, TPU, and Nylon.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

interface NumberFieldProps {
  label: string;
  value: number;
  defaultValue: number;
  unit: string;
  warning?: string | null;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

function NumberField({
  label,
  value,
  defaultValue,
  unit,
  warning,
  onChange,
  onCommit,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    setDraft(String(value));
  }, [value]);
  const draftNumber = draft.trim() !== "" ? parseFloat(draft) : NaN;
  const activeValue = Number.isFinite(draftNumber) ? draftNumber : value;
  const modified = activeValue !== defaultValue;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-medium text-card-foreground">{label}</Label>
        {modified && (
          <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Modified
          </span>
        )}
      </div>
      <div className="relative">
        <Input
          type="number"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const parsed = parseFloat(e.target.value);
            if (e.target.value.trim() !== "" && Number.isFinite(parsed)) onChange(parsed);
          }}
          onBlur={() => {
            const parsed = parseFloat(draft);
            if (Number.isFinite(parsed)) {
              onChange(parsed);
              onCommit?.(parsed);
            } else {
              setDraft(String(value));
            }
          }}
          className={cn(
            "pr-10",
            modified && "border-primary/50 ring-1 ring-primary/20",
            warning && "border-destructive/60 ring-1 ring-destructive/20",
          )}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
          {unit}
        </span>
      </div>
      {warning && (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {warning}
        </p>
      )}
    </div>
  );
}

/** Where the collapsed/expanded state of the printer-limits notice is remembered. */
const LIMITS_NOTICE_KEY = "printops-limits-notice";

function FilamentPage() {
  const {
    settings,
    printers,
    setSelectedPrinterId,
    setSelectedFilamentType,
    updateProfile,
    resetProfile,
    resetAllProfilesForPrinter,
    addCustomFilament,
    deleteCustomFilament,
    syncProfileToAllPrinters,
    saveError,
    filamentSync,
  } = useAppSettingsContext();
  const [addOpen, setAddOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncMode, setSyncMode] = useState<FilamentSyncMode>("spool");
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** True once the user has edited something for the current printer + filament. */
  const [edited, setEdited] = useState(false);
  /** Whether the printer-limits notice is collapsed; remembered on this device. */
  const [limitsMinimized, setLimitsMinimized] = useState(false);
  /** The printer + filament pair whose starting-values note was dismissed. */
  const [dismissedStartingNotice, setDismissedStartingNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      setLimitsMinimized(localStorage.getItem(LIMITS_NOTICE_KEY) === "minimized");
    } catch {
      /* storage unavailable — leave the notice expanded */
    }
  }, []);

  const toggleLimitsNotice = () => {
    const next = !limitsMinimized;
    setLimitsMinimized(next);
    try {
      localStorage.setItem(LIMITS_NOTICE_KEY, next ? "minimized" : "expanded");
    } catch {
      /* storage unavailable — the choice still applies for this visit */
    }
  };

  const isCustom = !isBuiltInFilament(settings.selectedFilamentType);
  const track = useTrackEvent();

  const printer = getPrinterById(settings.selectedPrinterId, printers);
  const filament = settings.selectedFilamentType;
  const profile = getProfile(settings, settings.selectedPrinterId, filament);
  const startingNoticeKey = `${settings.selectedPrinterId}:${filament}`;
  const showStartingNotice =
    isCustom && !isModified(profile) && dismissedStartingNotice !== startingNoticeKey;
  const capabilityWarnings = getFilamentCapabilityWarnings(
    settings.selectedPrinterId,
    filament,
    profile,
    settings.customFilaments,
    printers,
  );
  const nozzleWarning = getTempOverrideWarning(
    settings.selectedPrinterId,
    "nozzle",
    profile.nozzleTempC.current,
    printers,
  );
  const bedWarning = getTempOverrideWarning(
    settings.selectedPrinterId,
    "bed",
    profile.bedTempC.current,
    printers,
  );

  const patch = (partial: Partial<FilamentProfile>) => {
    setEdited(true);
    updateProfile(settings.selectedPrinterId, filament, partial);
  };

  /** Fires on blur only, and only when the committed value differs from default. */
  const commitField = (field: keyof FilamentProfile, value: number, defaultValue: number) => {
    if (!Number.isFinite(value) || value === defaultValue) return;
    track({
      eventName: "filament_field_edited",
      printerId: settings.selectedPrinterId,
      filamentType: filament,
      detail: { field: field as string },
    });
  };

  const handleResetProfile = () => {
    setEdited(true);
    resetProfile(settings.selectedPrinterId, filament);
    track({
      eventName: "filament_reset",
      printerId: settings.selectedPrinterId,
      filamentType: filament,
    });
  };

  const handleResetAll = () => {
    setEdited(true);
    resetAllProfilesForPrinter(settings.selectedPrinterId);
    track({
      eventName: "filament_reset_all",
      printerId: settings.selectedPrinterId,
    });
  };

  const handleFilamentChange = (value: FilamentType) => {
    setSelectedFilamentType(value);
    track({
      eventName: "filament_selected",
      printerId: settings.selectedPrinterId,
      filamentType: value,
    });
  };

  // The saved note only speaks for the machine + filament it was shown on.
  useEffect(() => {
    setEdited(false);
    setSyncStatus(null);
  }, [settings.selectedPrinterId, filament]);

  const openSyncDialog = () => {
    setSyncMode("spool");
    setSyncOpen(true);
  };

  const handleSync = () => {
    const targetCount = Math.max(0, printers.length - 1);
    syncProfileToAllPrinters(settings.selectedPrinterId, filament, syncMode);
    setEdited(true);
    setSyncOpen(false);
    setSyncStatus(
      `Synced ${syncMode === "spool" ? "spool settings" : "all settings"} to ${targetCount} other ${targetCount === 1 ? "printer" : "printers"}.`,
    );
    track({
      eventName: "filament_synced_all",
      printerId: settings.selectedPrinterId,
      filamentType: analyticsFilamentLabel(filament) ?? "Custom",
      detail: { mode: syncMode, targetCount },
    });
  };



  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Filament Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Starting points for {printer.name}. Fine-tune for your brand.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PrinterSelector
              value={settings.selectedPrinterId}
              onChange={setSelectedPrinterId}
              className="w-44"
            />
            <Select
              value={filament}
              onValueChange={(v) => handleFilamentChange(v as FilamentType)}
            >
              <SelectTrigger className="w-32" aria-label="Select filament">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FILAMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
                {settings.customFilaments.map((f) => (
                  <SelectItem key={`custom-${f.name}`} value={f.name}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddOpen(true)}
              disabled={settings.customFilaments.length >= MAX_CUSTOM_FILAMENTS}
              title={
                settings.customFilaments.length >= MAX_CUSTOM_FILAMENTS
                  ? `You can have up to ${MAX_CUSTOM_FILAMENTS} custom filaments`
                  : undefined
              }
            >
              <Plus className="mr-1 h-4 w-4" />
              Add custom filament
            </Button>
          </div>
        </div>

        <div className="mb-6 rounded-lg border border-border bg-muted/40">
          <button
            type="button"
            onClick={toggleLimitsNotice}
            aria-expanded={!limitsMinimized}
            aria-controls="printer-limits-notice"
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-primary" />
            <span className="font-medium text-foreground">Stay inside your printer's limits.</span>
            <ChevronDown
              className={cn(
                "ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                limitsMinimized && "-rotate-90",
              )}
            />
          </button>
          {!limitsMinimized && (
            <div id="printer-limits-notice" className="px-4 pb-3">
              <p className="pl-6 text-sm text-muted-foreground">
                We recommend against running filaments that exceed what the {printer.shortName} is
                rated for — hotend up to {printer.maxNozzleTemp}°C, bed up to {printer.maxBedTemp}°C
                {printer.hasEnclosure || printer.hasHeatedChamber
                  ? ", enclosed chamber"
                  : ", open frame"}
                . Pushing past those ratings risks damaging the hotend, bed, or wiring and usually
                gives warped, weak parts. If a material needs more than your machine offers, pick a
                lower-temperature filament instead.
              </p>
            </div>
          )}
        </div>

        {capabilityWarnings.length > 0 && (
          <div className="mb-6 space-y-2">
            {capabilityWarnings.map((warning, i) => (
              <div
                key={i}
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-4 py-3 text-sm",
                  warning.level === "danger"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-primary/30 bg-primary/5 text-foreground",
                )}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="font-medium">Not recommended: </span>
                  {warning.message}
                </span>
              </div>
            ))}
          </div>
        )}


        {filamentSync.mergedNotice && (
          <div
            role="status"
            className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary"
          >
            <span>We combined this device's filament settings with your account.</span>
            <button
              type="button"
              onClick={filamentSync.dismissMergedNotice}
              aria-label="Dismiss message"
              className="shrink-0 rounded p-0.5 hover:bg-primary/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>
                {filament} on {printer.shortName}
              </CardTitle>
              <CardDescription>
                {isCustom
                  ? "Your custom filament. Defaults are the values you entered when you created it."
                  : "Default values from manufacturer docs and community consensus."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={openSyncDialog}
                disabled={printers.length <= 1}
              >
                <RefreshCw className="mr-1.5 h-4 w-4" />
                Sync to all printers
              </Button>
              <Button variant="outline" size="sm" onClick={handleResetProfile}>
                <RotateCcw className="mr-1.5 h-4 w-4" />
                Reset this filament
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="More options">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={handleResetAll}>
                    Reset all filaments for {printer.shortName}
                  </DropdownMenuItem>
                  {isCustom && (
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete custom filament "{filament}"
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {showStartingNotice && (
              <div
                role="note"
                className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                <p className="flex-1">
                  Starting values were copied from when you created this filament. Review
                  temperatures, speed and retraction for this machine.
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="-mr-1 -mt-1 h-6 w-6 shrink-0"
                  aria-label="Dismiss starting values note"
                  onClick={() => setDismissedStartingNotice(startingNoticeKey)}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="filament-manufacturer">Manufacturer (optional)</Label>
              <Input
                id="filament-manufacturer"
                placeholder="e.g. Polymaker, Hatchbox, Prusament"
                value={profile.manufacturer ?? ""}
                maxLength={100}
                onChange={(e) => patch({ manufacturer: e.target.value })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                label="Nozzle temperature"
                value={profile.nozzleTempC.current}
                defaultValue={profile.nozzleTempC.default}
                unit="°C"
                warning={nozzleWarning}
                onChange={(v) => patch({ nozzleTempC: { ...profile.nozzleTempC, current: v } })}
                onCommit={(v) => commitField("nozzleTempC", v, profile.nozzleTempC.default)}
              />
              <NumberField
                label="Bed temperature"
                value={profile.bedTempC.current}
                defaultValue={profile.bedTempC.default}
                unit="°C"
                warning={bedWarning}
                onChange={(v) => patch({ bedTempC: { ...profile.bedTempC, current: v } })}
                onCommit={(v) => commitField("bedTempC", v, profile.bedTempC.default)}
              />

              <NumberField
                label="Print speed"
                value={profile.printSpeedMmS.current}
                defaultValue={profile.printSpeedMmS.default}
                unit="mm/s"
                onChange={(v) => patch({ printSpeedMmS: { ...profile.printSpeedMmS, current: v } })}
                onCommit={(v) => commitField("printSpeedMmS", v, profile.printSpeedMmS.default)}
              />
              <NumberField
                label="Fan speed"
                value={profile.fanSpeedPercent.current}
                defaultValue={profile.fanSpeedPercent.default}
                unit="%"
                onChange={(v) => patch({ fanSpeedPercent: { ...profile.fanSpeedPercent, current: v } })}
                onCommit={(v) => commitField("fanSpeedPercent", v, profile.fanSpeedPercent.default)}
              />
              <NumberField
                label="Retraction distance"
                value={profile.retractionDistanceMm.current}
                defaultValue={profile.retractionDistanceMm.default}
                unit="mm"
                onChange={(v) =>
                  patch({ retractionDistanceMm: { ...profile.retractionDistanceMm, current: v } })
                }
                onCommit={(v) =>
                  commitField("retractionDistanceMm", v, profile.retractionDistanceMm.default)
                }
              />
              <NumberField
                label="Retraction speed"
                value={profile.retractionSpeedMmS.current}
                defaultValue={profile.retractionSpeedMmS.default}
                unit="mm/s"
                onChange={(v) =>
                  patch({ retractionSpeedMmS: { ...profile.retractionSpeedMmS, current: v } })
                }
                onCommit={(v) =>
                  commitField("retractionSpeedMmS", v, profile.retractionSpeedMmS.default)
                }
              />
              {profile.chamberTempC.applicable && (
                <NumberField
                  label="Chamber temperature"
                  value={profile.chamberTempC.current}
                  defaultValue={profile.chamberTempC.default}
                  unit="°C"
                  onChange={(v) =>
                    patch({ chamberTempC: { ...profile.chamberTempC, current: v } })
                  }
                  onCommit={(v) => commitField("chamberTempC", v, profile.chamberTempC.default)}
                />
              )}
            </div>


            <div className="space-y-1.5">
              <Label htmlFor="notes" className="text-sm font-medium text-card-foreground">
                Notes
              </Label>
              <Textarea
                id="notes"
                placeholder="e.g. works better with door cracked open, brand-specific quirks..."
                value={profile.notes}
                maxLength={2000}
                onChange={(e) => patch({ notes: e.target.value })}
                rows={4}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              Starting points only. Results vary by filament brand, printer condition and room. Check your printer
              manufacturer&apos;s limits and safety guidance, and never leave a heating printer unattended.
            </p>

            <p
              aria-live="polite"
              className={cn(
                "flex items-center gap-1.5 text-xs",
                saveError ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {edited && (
                <>
                  {saveError ? (
                    <CircleAlert className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {saveError
                    ? "Couldn't save changes on this device"
                    : "Changes saved on this device"}
                </>
              )}
            </p>

            {filamentSync.signedIn && (
              <p
                aria-live="polite"
                className={cn(
                  "flex items-center gap-1.5 text-xs",
                  filamentSync.status === "error" ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {edited && filamentSync.status !== "idle" && (
                  <>
                    {filamentSync.status === "error" ? (
                      <CircleAlert className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {filamentSync.status === "error"
                      ? "Couldn't sync to your account. Will retry."
                      : "Synced to your account"}
                  </>
                )}
              </p>
            )}
            {filamentSync.signedIn && filamentSync.warning && (
              <p className="text-xs text-muted-foreground">{filamentSync.warning}</p>
            )}

            {isModified(profile) && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">
                You have modified the default values for this filament. Use the reset button to
                restore them.
              </div>
            )}
            <p aria-live="polite" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {syncStatus && (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  {syncStatus}
                </>
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      <AddCustomFilamentDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        existingNames={[...FILAMENT_TYPES, ...settings.customFilaments.map((f) => f.name)]}
        chamberApplicable={profile.chamberTempC.applicable}
        getStartValues={(type) => {
          const p = getProfile(settings, settings.selectedPrinterId, type);
          return {
            values: profileToValues(p),
            needsEnclosure: filamentNeedsEnclosure(type, settings.customFilaments),
          };
        }}
        onCreate={(f) => {
          addCustomFilament(f);
          track({ eventName: "custom_filament_created", printerId: settings.selectedPrinterId, filamentType: f.name });
        }}
      />

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sync {filament} to all printers?</DialogTitle>
            <DialogDescription>
              Copy settings from {printer.shortName} to {Math.max(0, printers.length - 1)} other {printers.length - 1 === 1 ? "printer" : "printers"}. Each printer keeps its own default values.
            </DialogDescription>
          </DialogHeader>
          <RadioGroup
            value={syncMode}
            onValueChange={(value) => setSyncMode(value as FilamentSyncMode)}
            className="gap-3"
            aria-label="Settings to sync"
          >
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
              <RadioGroupItem value="spool" id="sync-spool" className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium text-foreground">Spool settings only</span>
                <span className="block text-xs text-muted-foreground">
                  Temperatures, fan speed, manufacturer and notes. Print speed and retraction stay per printer.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
              <RadioGroupItem value="all" id="sync-all" className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium text-foreground">All settings</span>
                <span className="block text-xs text-muted-foreground">
                  Also copy print speed and retraction settings to every other printer.
                </span>
              </span>
            </label>
          </RadioGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setSyncOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSync}>Sync settings</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{filament}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the filament and its settings from every printer. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                deleteCustomFilament(filament);
                track({ eventName: "custom_filament_deleted", filamentType: filament });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

const FORM_FIELDS: { key: keyof FilamentValues; label: string; unit: string }[] = [
  { key: "nozzleTempC", label: "Nozzle temperature", unit: "°C" },
  { key: "bedTempC", label: "Bed temperature", unit: "°C" },
  { key: "printSpeedMmS", label: "Print speed", unit: "mm/s" },
  { key: "fanSpeedPercent", label: "Fan speed", unit: "%" },
  { key: "retractionDistanceMm", label: "Retraction distance", unit: "mm" },
  { key: "retractionSpeedMmS", label: "Retraction speed", unit: "mm/s" },
  { key: "chamberTempC", label: "Chamber temperature", unit: "°C" },
];

interface AddCustomFilamentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNames: string[];
  chamberApplicable: boolean;
  getStartValues: (type: FilamentType) => { values: FilamentValues; needsEnclosure: boolean };
  onCreate: (filament: CustomFilament) => void;
}

function AddCustomFilamentDialog({
  open,
  onOpenChange,
  existingNames,
  chamberApplicable,
  getStartValues,
  onCreate,
}: AddCustomFilamentDialogProps) {
  const initial = () => getStartValues("PLA");
  const [name, setName] = useState("");
  const [startFrom, setStartFrom] = useState<string>("PLA");
  const [needsEnclosure, setNeedsEnclosure] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const applyStart = (type: FilamentType) => {
    const start = getStartValues(type);
    setStartFrom(type);
    setNeedsEnclosure(start.needsEnclosure);
    setValues(
      Object.fromEntries(
        FORM_FIELDS.map((f) => [f.key, String(start.values[f.key] ?? 0)]),
      ),
    );
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setName("");
      setSubmitted(false);
      const start = initial();
      setStartFrom("PLA");
      setNeedsEnclosure(start.needsEnclosure);
      setValues(Object.fromEntries(FORM_FIELDS.map((f) => [f.key, String(start.values[f.key] ?? 0)])));
    }
    onOpenChange(next);
  };

  // Reset the form whenever the dialog is opened from outside.
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) handleOpenChange(true);
  }

  const visibleFields = FORM_FIELDS.filter((f) => f.key !== "chamberTempC" || chamberApplicable);
  const nameError = validateCustomFilamentName(name, existingNames);
  const fieldErrors = Object.fromEntries(
    visibleFields.map((f) => [f.key, validateFilamentValue(f.key, parseFloat(values[f.key] ?? ""))]),
  ) as Record<string, string | null>;
  const hasErrors = Boolean(nameError) || Object.values(fieldErrors).some(Boolean);

  const submit = () => {
    setSubmitted(true);
    if (hasErrors) return;
    const parsed: FilamentValues = {
      nozzleTempC: parseFloat(values["nozzleTempC"]!),
      bedTempC: parseFloat(values["bedTempC"]!),
      printSpeedMmS: parseFloat(values["printSpeedMmS"]!),
      fanSpeedPercent: parseFloat(values["fanSpeedPercent"]!),
      retractionDistanceMm: parseFloat(values["retractionDistanceMm"]!),
      retractionSpeedMmS: parseFloat(values["retractionSpeedMmS"]!),
      ...(chamberApplicable ? { chamberTempC: parseFloat(values["chamberTempC"]!) } : {}),
    };
    onCreate({ name: name.trim(), needsEnclosure, values: parsed });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add custom filament</DialogTitle>
          <DialogDescription>
            It will appear on every printer. Each printer keeps its own settings for it, starting from the values you enter here.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cf-name">Name</Label>
            <Input
              id="cf-name"
              value={name}
              maxLength={CUSTOM_FILAMENT_NAME_MAX + 10}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. PC Blend"
              autoFocus
            />
            {submitted && nameError && <p className="text-xs text-destructive">{nameError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Start from</Label>
            <Select value={startFrom} onValueChange={applyStart}>
              <SelectTrigger aria-label="Start from filament">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {existingNames.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={needsEnclosure}
              onCheckedChange={(v) => setNeedsEnclosure(v === true)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium text-foreground">Needs an enclosure</span>
              <span className="block text-xs text-muted-foreground">
                For materials that warp or crack on open-frame printers.
              </span>
            </span>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {visibleFields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={`cf-${f.key}`}>
                  {f.label} <span className="text-muted-foreground">({f.unit})</span>
                </Label>
                <Input
                  id={`cf-${f.key}`}
                  type="number"
                  step="any"
                  min={FIELD_LIMITS[f.key].min}
                  max={FIELD_LIMITS[f.key].max}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
                {submitted && fieldErrors[f.key] && (
                  <p className="text-xs text-destructive">{fieldErrors[f.key]}</p>
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Create filament</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
