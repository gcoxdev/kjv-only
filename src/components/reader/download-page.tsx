import { bundleFreshness, describeOfflineBundle, loadOfflineInventory, readSavedOfflineInventory, readBundleReceipt, saveBundleReceipt, type OfflineInventory, type BundleReceipt } from '@/lib/offline-inventory';
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  AudioLinesIcon,
  DownloadIcon,
  HardDriveDownloadIcon,
  MapIcon,
  RotateCwIcon,
  Trash2Icon,
} from "lucide-react";

import type { Book } from "@/types/bible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import {
  Progress,
  ProgressLabel,
} from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePwaLifecycle } from "@/hooks/use-pwa-lifecycle";
import { PwaUpdatesPanel } from "@/components/reader/pwa-updates-panel";
import { PwaRecoveryPanel } from "@/components/reader/pwa-recovery-panel";
import { StorageProtectionControl } from "@/components/reader/storage-protection";
import {
  GENEALOGY_ASSET_VERSION,
  STRONGS_ASSET_VERSION,
  loadAncientMap,
} from "@/lib/reader-data";
import {
  buildAudioUrls,
  deleteOfflineAssetBatch,
  downloadOfflineAssetBatch,
  formatOfflineBytes,
  getCachedOfflineAssetKeys,
  loadCoreOfflineUrls,
} from "@/lib/offline-downloads";

type DownloadPageProps = {
  books: Book[];
  canInstallPwa?: boolean;
  isPwaInstalled?: boolean;
  onInstallPwa?: () => void | Promise<void>;
  onExportNotes?: () => void;
  onExportBookmarks?: () => void;
};

type BundleId = "core" | "maps" | "audio-ot" | "audio-nt";

type BundleDefinition = {
  id: BundleId;
  title: string;
  description: string;
  icon: typeof HardDriveDownloadIcon;
  urls: string[];
  preparationError?: string | null;
};

type BundleStatus = {
  total: number;
  cached: number;
  completed: number;
  downloading: boolean;
  error: string | null;
};


function bundleCachedPercent(status: BundleStatus) {
  return status.total > 0 ? Math.round((status.cached / status.total) * 100) : 0;
}

function bundleDownloadPercent(status: BundleStatus) {
  return status.total > 0 ? Math.round((status.completed / status.total) * 100) : 0;
}

function bundleStatusLabel(status: BundleStatus) {
  if (status.downloading) {
    return "Downloading";
  }
  if (status.cached === 0) {
    return "Not downloaded";
  }
  if (status.cached >= status.total && status.total > 0) {
    return "Fully cached";
  }
  return "Partially cached";
}

export function DownloadPage(props: DownloadPageProps) {
  const { status: appStatus } = usePwaLifecycle();
  // Details needs no inventory requests. Once opened, keep downloads running across tabs.
  const [libraryOpened, setLibraryOpened] = useState(!appStatus.updateAvailable);

  return (
    <Tabs
      defaultValue={appStatus.updateAvailable ? "updates" : "offline"}
      onValueChange={(value) => {
        if (value !== "updates") setLibraryOpened(true);
      }}
      className="@container min-w-0 gap-4 leading-normal text-foreground"
    >
      <TabsList aria-label="Download sections" className="grid w-full grid-cols-3 group-data-horizontal/tabs:h-10">
        <TabsTrigger value="offline">Offline</TabsTrigger>
        <TabsTrigger value="updates">Updates</TabsTrigger>
        <TabsTrigger value="storage">Storage</TabsTrigger>
      </TabsList>

      <TabsContent value="updates">
        <PwaUpdatesPanel />
      </TabsContent>
      {libraryOpened && <OfflineLibrary {...props} />}
    </Tabs>
  );
}

function OfflineLibrary({
  books,
  canInstallPwa = false,
  isPwaInstalled = false,
  onInstallPwa,
  onExportNotes,
  onExportBookmarks,
}: DownloadPageProps) {
  const [inventory, setInventory] = useState<OfflineInventory | null>(null);
  const [inventoryChecked, setInventoryChecked] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [bundleDetails, setBundleDetails] = useState<Record<string, { bytes: number; version: string } | null>>({});
  const [receipts, setReceipts] = useState<Record<string, BundleReceipt | null>>(() => Object.fromEntries(['core', 'maps', 'audio-ot', 'audio-nt'].map((id) => [id, readBundleReceipt(id)])));
  const [cacheError, setCacheError] = useState<string | null>(null);
  const [mapPreparationError, setMapPreparationError] = useState<string | null>(null);
  const reloadInventory = useCallback(async () => {
    setInventoryLoading(true);
    try {
      const nextInventory = await loadOfflineInventory();
      const nextCoreUrls = await loadCoreOfflineUrls();
      setInventory(nextInventory);
      setCoreUrls(nextCoreUrls);
      setCorePreparationError(null);
      setInventoryChecked(true);
      setInventoryError(null);
    } catch {
      const savedInventory = await readSavedOfflineInventory();
      if (savedInventory) setInventory(savedInventory);
      setInventoryChecked(false);
      setInventoryError('Could not check the latest bundle information. Connect to the internet and try again.');
    } finally { setInventoryLoading(false); }
  }, []);
  useEffect(() => { void reloadInventory(); }, [reloadInventory]);
  const [coreUrls, setCoreUrls] = useState<string[] | null>(null);
  const [corePreparationError, setCorePreparationError] = useState<string | null>(
    null,
  );
  const [mapUrls, setMapUrls] = useState<string[] | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<{
    usage: number;
    quota: number;
  } | null>(null);
  const [bundleStatuses, setBundleStatuses] = useState<Record<BundleId, BundleStatus>>({
    core: { total: 0, cached: 0, completed: 0, downloading: false, error: null },
    maps: { total: 0, cached: 0, completed: 0, downloading: false, error: null },
    "audio-ot": { total: 0, cached: 0, completed: 0, downloading: false, error: null },
    "audio-nt": { total: 0, cached: 0, completed: 0, downloading: false, error: null },
  });
  const [activeBundleId, setActiveBundleId] = useState<BundleId | null>(null);
  const [clearingBundleId, setClearingBundleId] = useState<BundleId | null>(null);

  useEffect(() => {
    let cancelled = false;

    void loadCoreOfflineUrls()
      .then((urls) => {
        if (cancelled) {
          return;
        }
        setCoreUrls(urls);
        setCorePreparationError(null);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setCoreUrls([]);
        setCorePreparationError("Could not prepare the Bible download. Reload this page to try again.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void loadAncientMap().then((entries) => {
      if (cancelled) {
        return;
      }
      const geometryUrls = Array.from(
        new Set(entries.map((entry) => `/maps/geometry/${entry.geojson_file}`)),
      );
      setMapUrls(["/maps/data/map.json", ...geometryUrls]);
    }).catch(() => { if (!cancelled) { setMapUrls([]); setMapPreparationError("Could not prepare the map download. Reload this page to try again."); } });

    return () => {
      cancelled = true;
    };
  }, []);

  const bundleDefinitions = useMemo<BundleDefinition[]>(() => {
    const definitions: BundleDefinition[] = [
      {
        id: "core",
        title: "Core Bible Data",
        description:
          "Bible text, study tools, and chapter quizzes.",
        icon: HardDriveDownloadIcon,
        urls: coreUrls
          ? [
              ...coreUrls,
              `/references/genealogy.compact.min.json?v=${GENEALOGY_ASSET_VERSION}`,
              `/references/strongs-greek.compact.min.json?v=${STRONGS_ASSET_VERSION}`,
              `/references/strongs-hebrew.compact.min.json?v=${STRONGS_ASSET_VERSION}`,
            ]
          : [],
        preparationError: corePreparationError,
      },
      {
        id: "maps",
        title: "Maps",
        description:
          "Explore places mentioned in the Bible.",
        icon: MapIcon,
        urls: inventory?.mapUrls ?? mapUrls ?? [],
        preparationError: inventory?.mapUrls ? null : mapPreparationError,
      },
      {
        id: "audio-ot",
        title: "Old Testament Audio",
        description: "Listen to Genesis through Malachi.",
        icon: AudioLinesIcon,
        urls: buildAudioUrls(books, "old"),
      },
      {
        id: "audio-nt",
        title: "New Testament Audio",
        description: "Listen to Matthew through Revelation.",
        icon: AudioLinesIcon,
        urls: buildAudioUrls(books, "new"),
      },
    ];

    return definitions;
  }, [books, corePreparationError, coreUrls, mapUrls, mapPreparationError, inventory]);

  useEffect(() => {
    let cancelled = false;
    if (!inventory) return;
    void Promise.all(bundleDefinitions.map(async (bundle) => [bundle.id, await describeOfflineBundle(bundle.urls, inventory)] as const))
      .then((entries) => { if (!cancelled) setBundleDetails(Object.fromEntries(entries)); })
      .catch(() => { if (!cancelled) setInventoryError('Could not read bundle sizes and versions.'); });
    return () => { cancelled = true; };
  }, [bundleDefinitions, inventory]);

  const totalCachedFiles = useMemo(
    () =>
      Object.values(bundleStatuses).reduce((count, status) => count + status.cached, 0),
    [bundleStatuses],
  );

  const totalBundleFiles = useMemo(
    () =>
      Object.values(bundleStatuses).reduce((count, status) => count + status.total, 0),
    [bundleStatuses],
  );

  const refreshStorageEstimate = useCallback(async () => {
    if (!("storage" in navigator) || typeof navigator.storage.estimate !== "function") {
      setStorageEstimate(null);
      return;
    }

    const estimate = await navigator.storage.estimate().catch(() => null);
    if (!estimate) { setStorageEstimate(null); return; }
    setStorageEstimate({
      usage: estimate.usage ?? 0,
      quota: estimate.quota ?? 0,
    });
  }, []);

  const refreshBundleStatuses = useCallback(async () => {
    const cachedKeys = await getCachedOfflineAssetKeys().catch(() => null);
    if (!cachedKeys) { setCacheError("Offline storage is unavailable. Check your browser storage settings and try again."); return; }
    setCacheError(null);
    setBundleStatuses((current) => {
      const next = { ...current };
      for (const bundle of bundleDefinitions) {
        const cached = bundle.urls.reduce((count, url) => {
          const normalized = new URL(url, window.location.origin);
          return count + Number(cachedKeys.has(`${normalized.pathname}${normalized.search}`));
        }, 0);
        next[bundle.id] = {
          ...next[bundle.id],
          total: bundle.urls.length,
          cached,
          completed: next[bundle.id].downloading ? next[bundle.id].completed : cached,
        };
      }
      return next;
    });
  }, [bundleDefinitions]);

  useEffect(() => {
    void refreshBundleStatuses();
    void refreshStorageEstimate();
  }, [refreshBundleStatuses, refreshStorageEstimate]);

  const runBundleDownload = useCallback(
    async (bundle: BundleDefinition, forceRefresh = false) => {
      if (bundle.urls.length === 0 || activeBundleId !== null || clearingBundleId !== null) {
        return;
      }

      setActiveBundleId(bundle.id);
      setBundleStatuses((current) => ({
        ...current,
        [bundle.id]: {
          ...current[bundle.id],
          total: bundle.urls.length,
          completed: 0,
          downloading: true,
          error: null,
        },
      }));

      try {
        const { failures, verified } = await downloadOfflineAssetBatch(
          bundle.urls,
          { forceRefresh, inventory },
          (completed, total) => {
            setBundleStatuses((current) => ({
              ...current,
              [bundle.id]: {
                ...current[bundle.id],
                total,
                completed,
                downloading: true,
                error: null,
              },
            }));
          },
        );

        setBundleStatuses((current) => ({
          ...current,
          [bundle.id]: {
            ...current[bundle.id],
            downloading: false,
            error:
              failures.length > 0
                ? `${failures.length} file${failures.length === 1 ? "" : "s"} failed to download or verify. Check your connection and storage; check for bundle updates before retrying.`
                : null,
          },
        }));
        const detail = inventory ? await describeOfflineBundle(bundle.urls, inventory) : null;
        if (!failures.length && detail && verified === bundle.urls.length && inventoryChecked) {
          const receipt = { version: detail.version, refreshedAt: Date.now() };
          saveBundleReceipt(bundle.id, receipt);
          setReceipts((current) => ({ ...current, [bundle.id]: receipt }));
        }
      } catch {
        setBundleStatuses((current) => ({ ...current, [bundle.id]: { ...current[bundle.id], downloading: false, error: 'Download failed. Check your connection and available browser storage, then try again.' } }));
      } finally {
        setActiveBundleId(null);
        await refreshBundleStatuses();
        await refreshStorageEstimate();
      }
    },
    [activeBundleId, clearingBundleId, refreshBundleStatuses, refreshStorageEstimate, inventory, inventoryChecked],
  );

  const clearBundleCache = useCallback(async (bundle: BundleDefinition) => {
    if (activeBundleId !== null || clearingBundleId !== null) {
      return;
    }

    setClearingBundleId(bundle.id);
    try {
      await deleteOfflineAssetBatch(bundle.urls);
      saveBundleReceipt(bundle.id, null);
      setReceipts((current) => ({ ...current, [bundle.id]: null }));
      setBundleStatuses((current) => ({
        ...current,
        [bundle.id]: {
          ...current[bundle.id],
          cached: 0,
          completed: 0,
          downloading: false,
          error: null,
        },
      }));
      await refreshBundleStatuses();
      await refreshStorageEstimate();
    } catch {
      setBundleStatuses((current) => ({ ...current, [bundle.id]: { ...current[bundle.id], error: "Could not clear this bundle. Try again." } }));
    } finally {
      setClearingBundleId(null);
    }
  }, [activeBundleId, clearingBundleId, refreshBundleStatuses, refreshStorageEstimate]);

  const coreBundle = bundleDefinitions.find((bundle) => bundle.id === "core") ?? null;
  const refreshCoreBundle = useCallback(async () => {
    if (!coreBundle) {
      return;
    }
    await runBundleDownload(coreBundle, true);
  }, [coreBundle, runBundleDownload]);

  const busy = inventoryLoading || activeBundleId !== null || clearingBundleId !== null;

  return (
    <>
      <TabsContent value="offline" className="space-y-4">
        {isPwaInstalled ? (
          <Badge variant="secondary">App installed on this device</Badge>
        ) : canInstallPwa ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 p-3">
            <p className="text-sm">Open KJV Only from your home screen.</p>
            <Button onClick={() => void onInstallPwa?.()}>Install App</Button>
          </div>
        ) : (
          <details className="rounded-xl bg-muted/60 p-3">
            <summary className="cursor-pointer font-medium">Install the app on this device</summary>
            <p className="mt-2 text-muted-foreground">
              On iPhone or iPad, open Safari, tap Share, then Add to Home Screen.
              In other browsers, look for Install app or Add to Home screen in the menu.
              Choose what to save offline below.
            </p>
          </details>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Offline library</h2>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => { void reloadInventory(); void refreshBundleStatuses(); }}
          >
            <RotateCwIcon />
            {inventoryLoading ? "Checking…" : "Check for Bundle Updates"}
          </Button>
        </div>
        {inventoryError && <p role="status" className="text-muted-foreground">{inventoryError}</p>}
        {cacheError && <p role="alert" className="text-destructive">{cacheError}</p>}

        <div className="grid gap-4 @2xl:grid-cols-2">
          {bundleDefinitions.map((bundle) => {
            const status = bundleStatuses[bundle.id];
            const percent = status.downloading ? bundleDownloadPercent(status) : bundleCachedPercent(status);
            const Icon = bundle.icon;
            const isReady = bundle.urls.length > 0 && !bundle.preparationError;
            const detail = bundleDetails[bundle.id];
            const receipt = receipts[bundle.id];
            const isFullyCached = status.cached === status.total && status.total > 0;
            const freshness = bundleFreshness(detail?.version, receipt, isFullyCached, inventoryChecked);

            return (
              <Card key={bundle.id}>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Icon className="size-5 shrink-0 text-muted-foreground" />
                    <CardTitle>{bundle.title}</CardTitle>
                  </div>
                  <CardDescription>{bundle.description}</CardDescription>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant={isFullyCached ? "secondary" : "outline"}>
                      {bundleStatusLabel(status)}
                    </Badge>
                    <span>{detail ? formatOfflineBytes(detail.bytes) : "Size unavailable"}</span>
                    {freshness !== "Freshness unknown" && !status.downloading && (
                      <span className="font-medium text-foreground">{freshness}</span>
                    )}
                  </div>
                  {(status.downloading || (status.cached > 0 && !isFullyCached)) && (
                    <Progress value={percent}>
                      <ProgressLabel>{status.downloading ? "Downloading" : "Saved offline"}</ProgressLabel>
                      <span className="ml-auto tabular-nums">{percent}%</span>
                    </Progress>
                  )}
                  {(status.error || bundle.preparationError) && (
                    <p role="alert" className="text-sm text-destructive">{status.error ?? bundle.preparationError}</p>
                  )}
                  <Button
                    variant={isFullyCached ? "outline" : "default"}
                    disabled={!isReady || busy}
                    aria-label={isFullyCached ? "Check for Missing Files" : `Download ${bundle.title}`}
                    onClick={() => void runBundleDownload(bundle)}
                  >
                    {!isFullyCached && <DownloadIcon />}
                    {isFullyCached ? "Check for Missing Files" : "Download"}
                  </Button>
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer py-1 font-medium text-foreground">Manage files</summary>
                    <div className="mt-2 space-y-2">
                      <p><span>{status.cached}/{status.total}</span> files saved offline</p>
                      {freshness === "Freshness unknown" && <p>{freshness}</p>}
                      <p>Last verified download: {receipt ? new Date(receipt.refreshedAt).toLocaleString() : "Not recorded"}</p>
                      <p>Sizes are estimates. Refresh replaces and verifies every file. Clear removes this download from your device.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={!isReady || busy}
                          onClick={() => void runBundleDownload(bundle, true)}>
                          <RotateCwIcon /> Refresh Bundle
                        </Button>
                        <Button size="sm" variant="outline" disabled={!isReady || busy}
                          onClick={() => void clearBundleCache(bundle)}>
                          <Trash2Icon /> {clearingBundleId === bundle.id ? "Clearing…" : "Clear Bundle"}
                        </Button>
                      </div>
                    </div>
                  </details>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </TabsContent>

      <TabsContent value="storage" className="space-y-4">
        <Card>
          <CardContent>
            <CardTitle>Storage on this device</CardTitle>
            <p className="mt-2 text-muted-foreground">
              {storageEstimate
                ? `${formatOfflineBytes(storageEstimate.usage)} used of ${formatOfflineBytes(storageEstimate.quota)} available to this site.`
                : "Your browser doesn’t report how much space is available."}
            </p>
            <p className="text-muted-foreground">
              {totalCachedFiles} of {totalBundleFiles} files saved offline. To free up space, open Offline and choose Manage files.
            </p>
            <StorageProtectionControl />
          </CardContent>
        </Card>
        <PwaRecoveryPanel
          canRefreshCore={!!coreBundle?.urls.length && !coreBundle.preparationError && !busy}
          isRefreshingCore={activeBundleId === "core"}
          onRefreshCore={refreshCoreBundle}
          onExportNotes={onExportNotes}
          onExportBookmarks={onExportBookmarks}
        />
      </TabsContent>
    </>
  );
}
