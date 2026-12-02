import {
  useState,
  useEffect,
  useCallback,
  useRef,
  createContext,
  useContext,
  cloneElement,
  Component,
} from "react";
import {
  API_BASE,
  POLL_INTERVAL_MS,
  MACHINES,
  ALBUM_TYPES,
  DAMAGE_DEPTS,
  PAPER_SIZES,
  LOW_STOCK_THRESHOLD,
  THANK_U_CARDS_SIZES,
  SHEETS_PER_PACKET,
} from "./config.js";
import { ChatWidget, AdminChatPage } from "./ChatWidget.jsx";
import { usePolling } from "./usePolling.js";
import {
  ArrowRight,
  Calendar,
  Pen,
  SquareX,
  Trash,
  Printer,
  TriangleAlert,
  Flame,
  Activity,
  Speech,
  Scissors,
  BookOpen,
  Plus,
  Timer,
  ChevronDown,
  Search,
  Palette,
  Check,
  ArrowUp,
  Download,
  Gift,
  FileUp,
  Menu,
  X,
  Users,
  MoreVertical,
  CheckCircle2,
  Clock,
  Undo2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import logo from "./assets/logo.jpg";
import trackQR from "./assets/track-qr.png";
import "./index.css";


async function reportClientError(message, stack = "") {
  try {
    const token = await window.Clerk?.session?.getToken();
    fetch(`${API_BASE}/api/client-error`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message: String(message).slice(0, 300),
        page: window.location.pathname,
        stack: String(stack).slice(0, 800),
      }),
    }).catch(() => {});
  } catch {}
}

// ── API ───────────────────────────────────────────────────────────────────────
async function apiFetch(path, opts = {}) {
  // Get the Clerk session token (null if not signed in yet)
  let token = null;
  try {
    token = await window.Clerk?.session?.getToken();
  } catch {}

  const { headers: extraHeaders, ...rest } = opts;

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j.detail || msg;
    } catch {}
    if (res.status >= 500 && !path.startsWith("/api/client-error")) {
      reportClientError(`API ${res.status} ${path}: ${msg}`);
    }
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

const api = {
  boxJobs: (date = "", search = "", page = 1, status = "all") =>
    apiFetch(
      `/api/box-jobs?${date ? `date=${date}&` : ""}search=${encodeURIComponent(search)}&status=${status}&page=${page}&page_size=30`,
    ),
  boxJobDates: (year, month) =>
    apiFetch(`/api/box-jobs/dates-with-entries?year=${year}&month=${month}`),
  boxJobDone: (id, done, done_by) =>
    apiFetch(`/api/box-jobs/${id}/done`, {
      method: "PATCH",
      body: JSON.stringify({ done, done_by }),
    }),

  boxJobsDone: (search = "", page = 1, date = "") =>
    apiFetch(
      `/api/box-jobs/done?search=${encodeURIComponent(search)}&${date ? `date=${date}&` : ""}page=${page}&page_size=20`,
    ),
  boxJobDoneDates: (year, month) =>
    apiFetch(`/api/box-jobs/done-dates?year=${year}&month=${month}`),
  jobs: (done = false) => apiFetch(`/api/jobs?completed=${done}`),
  createJob: (body) =>
    apiFetch("/api/jobs", { method: "POST", body: JSON.stringify(body) }),
  updateJob: (id, body) =>
    apiFetch(`/api/jobs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteJob: (id) => apiFetch(`/api/jobs/${id}`, { method: "DELETE" }),
  getJob: (id) => apiFetch(`/api/jobs/${id}`),
  queue: (dept) => apiFetch(`/api/station/${dept}/queue`),
  jobFieldSuggestions: () => apiFetch(`/api/suggestions/job-fields`),
  advance: (id, dept, action, extra = {}) =>
    apiFetch(`/api/jobs/${id}/advance/${dept}`, {
      method: "POST",
      body: JSON.stringify({ action, ...extra }),
    }),
  searchJobs: (q) => apiFetch(`/api/jobs/search?q=${encodeURIComponent(q)}`),
  stats: () => apiFetch("/api/stats"),
  deptStats: () => apiFetch("/api/stats/departments"),
  deptMonthTotal: (year, month) =>
    apiFetch(`/api/stats/departments/monthly?year=${year}&month=${month}`),
  pendingPrintJobs: (search = "", page = 1) =>
    apiFetch(
      `/api/stats/pending-print-jobs?search=${encodeURIComponent(search)}&page=${page}&page_size=15`,
    ),
  albumBreakdown: (dept, date) =>
    apiFetch(
      `/api/stats/album-breakdown?dept=${dept}${date ? `&date=${date}` : ""}`,
    ),
  albumBreakdownDates: (dept, year, month) =>
    apiFetch(
      `/api/stats/album-breakdown/dates-with-entries?dept=${dept}&year=${year}&month=${month}`,
    ),
  albumJobsList: (dept, albumType, date, page = 1) =>
    apiFetch(
      `/api/stats/album-jobs?dept=${dept}&album_type=${albumType}${date ? `&date=${date}` : ""}&page=${page}&page_size=15`,
    ),
  printingSection: () => apiFetch("/api/stats/printing-section"),
  printingRebind: (date) =>
    apiFetch(`/api/stats/printing-rebind${date ? `?date=${date}` : ""}`),

  printingRebindJobs: (date, page = 1) =>
    apiFetch(
      `/api/stats/printing-rebind/jobs?${date ? `date=${date}&` : ""}page=${page}&page_size=15`,
    ),
  printingRebindDates: (year, month) =>
    apiFetch(
      `/api/stats/printing-rebind/dates-with-entries?year=${year}&month=${month}`,
    ),

  printingBreakdown: (ym) => {
    const [y, m] = ym ? ym.split("-") : [];
    return apiFetch(
      `/api/stats/printing-breakdown${ym ? `?year=${y}&month=${+m}` : ""}`,
    );
  },
  printingJobsList: (machine, album_type, date, page, ym) => {
    const [y, m] = ym ? ym.split("-") : [];
    return apiFetch(
      `/api/stats/printing-jobs?machine=${machine}&album_type=${album_type}${date ? `&date=${date}` : ""}${!date && ym ? `&year=${y}&month=${+m}` : ""}&page=${page}&page_size=15`,
    );
  },
  printingJobsDates: (machine, album_type, year, month) =>
    apiFetch(
      `/api/stats/printing-jobs/dates-with-entries?machine=${machine}&album_type=${album_type}&year=${year}&month=${month}`,
    ),
  setReason: (id, dept, reason) =>
    apiFetch(`/api/jobs/${id}/delay-reason/${dept}`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  presetReasons: (dept) => apiFetch(`/api/delay-reasons/${dept}`),
  updatePayment: (id, payment_by) =>
    apiFetch(`/api/jobs/${id}/payment`, {
      method: "PATCH",
      body: JSON.stringify({ payment_by }),
    }),
  knownPaymentNames: () => apiFetch(`/api/payment/known-names`),
  analytics: (from, to) => apiFetch(`/api/analytics?from=${from}&to=${to}`),
  stationHistory: (dept, search = "", page = 1, date = "") =>
    apiFetch(
      `/api/station/${dept}/history?search=${encodeURIComponent(search)}&${date ? `date=${date}&` : ""}page=${page}&page_size=15`,
    ),
  stationHistoryDates: (dept, year, month) =>
    apiFetch(
      `/api/station/${dept}/history/dates-with-entries?year=${year}&month=${month}`,
    ),
  operatorJobs: (dept, field, name, year, month, page = 1) =>
    apiFetch(
      `/api/stats/operator-jobs?dept=${dept}&field=${field}&name=${encodeURIComponent(name)}&year=${year}&month=${month}&page=${page}&page_size=15`,
    ),

  updateBoxPouch: (id, status) =>
    apiFetch(`/api/jobs/${id}/box-pouch`, {
      method: "PATCH",
      body: JSON.stringify({ box_pouch_status: status }),
    }),
  setAlbumType: (id, album_type) =>
    apiFetch(`/api/jobs/${id}/album-type`, {
      method: "PATCH",
      body: JSON.stringify({ album_type }),
    }),
  paperPrices: () => apiFetch(`/api/paper-prices`),
  paperUsageBreakdown: () => apiFetch(`/api/stats/paper-usage-breakdown`),
  undoPaperPacket: (logId) =>
    apiFetch(`/api/paper-packet-logs/${logId}/undo`, { method: "DELETE" }),
  updatePaperPrice: (id, unit_price) =>
    apiFetch(`/api/paper-prices/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ unit_price }),
    }),
  createDamage: (body) =>
    apiFetch(`/api/damages`, { method: "POST", body: JSON.stringify(body) }),
  // damages: (department, page = 1) => apiFetch(`/api/damages?${department ? `department=${department}&` : ""}page=${page}&page_size=20`),
  updateDamage: (id, body) =>
    apiFetch(`/api/damages/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...body, admin_override: IS_ADMIN }),
    }),
  deleteDamage: (id) =>
    apiFetch(`/api/damages/${id}${IS_ADMIN ? "?admin_override=true" : ""}`, {
      method: "DELETE",
    }),
  knownDamageOperators: (department) =>
    apiFetch(`/api/damages/known-operators?department=${department}`),
  damageStats: () => apiFetch(`/api/stats/damages`),

  paperStock: () => apiFetch(`/api/paper-stock`),
  resetAllPaperStock: () =>
    apiFetch(`/api/paper-stock/reset-all`, { method: "POST" }),
  addPaperPacket: (size) =>
    apiFetch(`/api/paper-stock/add-packet`, {
      method: "POST",
      body: JSON.stringify({ size }),
    }),
  paperPacketLogs: (page = 1) =>
    apiFetch(`/api/paper-packet-logs?page=${page}&page_size=20`),
  updatePacketLog: (id, size) =>
    apiFetch(`/api/paper-packet-logs/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ size }),
    }),
  deletePacketLog: (id) =>
    apiFetch(`/api/paper-packet-logs/${id}`, { method: "DELETE" }),
  createPaperUsage: (body) =>
    apiFetch(`/api/paper-usage`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  // paperUsage: (search = "", page = 1) =>
  //   apiFetch(`/api/paper-usage?search=${encodeURIComponent(search)}&page=${page}&page_size=20`),
  updatePaperUsage: (id, body) =>
    apiFetch(`/api/paper-usage/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePaperUsage: (id) =>
    apiFetch(`/api/paper-usage/${id}`, { method: "DELETE" }),
  knownPaperOperators: () => apiFetch(`/api/paper-usage/known-operators`),
  createThankYouCard: (body) =>
    apiFetch(`/api/thankyou-cards`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateThankYouCard: (id, body) =>
    apiFetch(`/api/thankyou-cards/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteThankYouCard: (id) =>
    apiFetch(`/api/thankyou-cards/${id}`, { method: "DELETE" }),
  thankYouCards: (machine = "", date = "", page = 1, ym = "") => {
    const [y, m] = ym ? ym.split("-") : [];
    return apiFetch(
      `/api/thankyou-cards?${machine ? `machine=${machine}&` : ""}${date ? `date=${date}&` : ""}${!date && ym ? `year=${y}&month=${+m}&` : ""}page=${page}&page_size=15`,
    );
  },
  thankYouCardDates: (year, month, machine = "") =>
    apiFetch(
      `/api/thankyou-cards/dates-with-entries?year=${year}&month=${month}${machine ? `&machine=${machine}` : ""}`,
    ),
  thankYouCardsByMachine: (ym) => {
    const [y, m] = ym ? ym.split("-") : [];
    return apiFetch(
      `/api/stats/thankyou-cards-by-machine${ym ? `?year=${y}&month=${+m}` : ""}`,
    );
  },
  thankYouCardStats: () => apiFetch(`/api/stats/thankyou-cards`),
  knownThankYouNames: () => apiFetch(`/api/thankyou-cards/known-names`),
  photographers: () => apiFetch(`/api/photographers`),
  createPhotographer: (body) =>
    apiFetch(`/api/photographers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updatePhotographer: (id, body) =>
    apiFetch(`/api/photographers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePhotographer: (id) =>
    apiFetch(`/api/photographers/${id}`, { method: "DELETE" }),
  paperStockStats: () => apiFetch(`/api/stats/paper-stock`),
  paperShortages: () => apiFetch(`/api/paper-stock/shortages`),
  damageDates: (year, month, department) =>
    apiFetch(
      `/api/damages/dates-with-entries?year=${year}&month=${month}${department ? `&department=${department}` : ""}`,
    ),

  damages: (department, page = 1, date = "") =>
    apiFetch(
      `/api/damages?${department ? `department=${department}&` : ""}${date ? `date=${date}&` : ""}page=${page}&page_size=20`,
    ),

  paperUsageDates: (year, month) =>
    apiFetch(`/api/paper-usage/dates-with-entries?year=${year}&month=${month}`),

  paperUsage: (search = "", page = 1, date = "") =>
    apiFetch(
      `/api/paper-usage?search=${encodeURIComponent(search)}&${date ? `date=${date}&` : ""}page=${page}&page_size=20`,
    ),

  track: (jobNo) => apiFetch(`/api/track/${encodeURIComponent(jobNo)}`),

  historyCustomers: () => apiFetch(`/api/history/customers`),
  customerMonth: (customer, ym, basis = "PRINTED", exact = false) => {
    const [y, m] = ym.split("-");
    return apiFetch(
      `/api/history/customer-month?customer=${encodeURIComponent(customer)}&year=${y}&month=${+m}&basis=${basis}&exact=${exact}`,
    );
  },

  adminSearchJob: (q) =>
    apiFetch(`/api/jobs/search?q=${encodeURIComponent(q)}`),
  adminJobTimeline: (jobId) => apiFetch(`/api/admin/jobs/${jobId}/timeline`),
  adminFixDate: (jobId, department, new_date) =>
    apiFetch(`/api/admin/jobs/${jobId}/date-correction`, {
      method: "PATCH",
      body: JSON.stringify({ department, new_date }),
    }),
  adminFullEditJob: (jobId, body) =>
    apiFetch(`/api/admin/jobs/${jobId}/full-edit`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  adminFullDeleteJob: (jobId) =>
    apiFetch(`/api/admin/jobs/${jobId}/full-delete`, { method: "DELETE" }),
  returnReasons: () => apiFetch(`/api/returns/reasons`),
  sendReturn: (body) =>
    apiFetch(`/api/returns/send`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  receiveReturn: (id, received_by) =>
    apiFetch(`/api/returns/${id}/receive`, {
      method: "POST",
      body: JSON.stringify({ received_by }),
    }),
  resolveReturn: (id, resolved_by, note) =>
    apiFetch(`/api/returns/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ resolved_by, note: note || undefined }),
    }),
  openReturns: (department = "") =>
    apiFetch(
      `/api/returns/open${department ? `?department=${department}` : ""}`,
    ),
};

function fmtPackets(sheets) {
  const total = Number(sheets) || 0;
  const packets = Math.floor(total / SHEETS_PER_PACKET);
  const remainder = total % SHEETS_PER_PACKET;
  if (total === 0) return "0 pkt";
  if (packets === 0) return `${remainder} sh`;
  if (remainder === 0) return `${packets} pkt`;
  return `${packets} pkt + ${remainder} sh`;
}

// 120 -> "1 packet and 20 papers", 200 -> "2 packets", 45 -> "45 papers"
function fmtPacketsLong(sheets) {
  const total = Number(sheets) || 0;
  const packets = Math.floor(total / SHEETS_PER_PACKET);
  const rem = total % SHEETS_PER_PACKET;
  const pk = `${packets} packet${packets !== 1 ? "s" : ""}`;
  const pp = `${rem} paper${rem !== 1 ? "s" : ""}`;
  if (total === 0) return "0 papers";
  if (packets === 0) return pp;
  if (rem === 0) return pk;
  return `${pk} and ${pp}`;
}

function parseUTC(s) {
  if (!s) return null;
  return new Date(s.endsWith("Z") ? s : s + "Z");
}

// ───────── ADD THESE (always Sri Lanka time, whatever the device timezone) ─────────
const SL_TZ = "Asia/Colombo";

function fmtSLDate(iso) {
  if (!iso) return "—";
  return parseUTC(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: SL_TZ,
  });
}
function fmtSLTime(iso) {
  if (!iso) return "—";
  return parseUTC(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: SL_TZ,
  });
}
function fmtSLDateTime(iso) {
  if (!iso) return "—";
  return `${fmtSLDate(iso)} · ${fmtSLTime(iso)}`;
}

function setIfChanged(setter) {
  return (newData) =>
    setter((prev) =>
      JSON.stringify(prev) === JSON.stringify(newData) ? prev : newData,
    );
}

// ── Role management ───────────────────────────────────────────────────────────
function initRole() {
  let role = sessionStorage.getItem("role");
  if (!role) {
    const p = window.location.pathname;
    if (p === "/entry") role = "ENTRY";
    else {
      const m = p.match(/^\/station\/([\w]+)$/);
      role = m ? m[1].toUpperCase() : "ADMIN";
    }
    sessionStorage.setItem("role", role);
  }
  return role;
}

const ROLE = initRole();
const IS_ADMIN = ROLE === "ADMIN";
const IS_SUPERVISOR = ROLE === "SUPERVISOR";
const IS_PRIVILEGED = IS_ADMIN || IS_SUPERVISOR;

function getDeptHomePath() {
  if (ROLE === "ENTRY") return "/entry";
  if (ROLE === "BOXMAKE") return "/boxmaker";
  if (["PRINTING", "LAMINATING", "LASER_CUTTING", "BINDING"].includes(ROLE))
    return `/station/${ROLE.toLowerCase()}`;
  return "/";
}

function getDeptLabel() {
  const map = {
    PRINTING: "Printing",
    LAMINATING: "Laminating",
    LASER_CUTTING: "Laser Cutting",
    BINDING: "Binding",
    ENTRY: "Entry",
    BOXMAKE: "Box Maker",
    SUPERVISOR: "Supervisor",
  };
  return map[ROLE] || "Station";
}

function downloadQR() {
  const a = document.createElement("a");
  a.href = trackQR;
  a.download = "ilab-album-tracking-qr.png";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ── Appearance / Theme customization ──────────────────────────────────────────
const THEME_STORAGE_KEY = `ilab-theme:${ROLE}`;

const DEFAULT_THEME = {
  name: "dark",
  bg0: "#0a0a0a",
  bg1: "#111111",
  bg2: "#080808",
  bg3: "#242424",
  border: "#4d4d4d",
  borderStrong: "#ffffff33",
  textPri: "#f0f0f0",
  textSec: "#e2e1e1",
  textDim: "#b3b3b3",
  accent: "#f5a623",
  font: 'Aptos, "Segoe UI", Arial, sans-serif',
  fontSize: "14",
  process: "#101501",
  cardBg: "#1c1c1eE0",
  cardInnerBg: "#000000",
  overlay: "rgba(0,0,0,.8)",

  green: "#22c55e",
  red: "#e53e3e",
  amber2: "#f59e0b",
  blue: "#3b82f6",
  cyan: "#06b6d4",
  purple: "#a855f7",

  surfaceSunken: "#000000",
  surfaceSunkenBorder: "#ffffff33",
  dangerBg: "#2a0000",
  dangerBorder: "#6a2a00",
  dangerText: "#ff9060",
  successBg: "#001a00",
  successBorder: "#1a4a1a",
  successText: "#6aaa6a",
  warnBg: "#1a1200",
  warnBorder: "#4a3800",
  warnText: "#f5ecd0",
  infoBg: "#0a0a1a",
  infoBorder: "#06b6d455",
  infoText: "#7fd4ff",
  dateIconInvert: "1",
  titleShadow: "var(--title-shadow)",
  snow: true,
};

const LIGHT_THEME = {
  name: "light",
  bg0: "#cfcece",
  bg1: "#aaa8a8",
  bg2: "#e6e6e6",
  bg3: "#d4d4d4",
  border: "#c5c5c5",
  borderStrong: "#00000026",
  textPri: "#000000",
  textSec: "#1a1a1a",
  textDim: "#4a4a4a",
  accent: "#3a61b4",
  font: 'Aptos, "Segoe UI", Arial, sans-serif',
  fontSize: "14",
  // proPipe:"#000000",

  cardBg: "#9c9898",
  cardInnerBg: "#645f5f",
  overlay: "rgba(0,0,0,.45)",
  process: "#92913d",

  green: "#049704",
  red: "#dc2626",
  amber2: "#d97706",
  blue: "#2563eb",
  cyan: "#0891b2",
  purple: "#7c3aed",

  surfaceSunken: "#e6e6e6",
  surfaceSunkenBorder: "#00000022",
  dangerBg: "#f79696",
  dangerBorder: "#f09d9d",
  dangerText: "#b91c1c",
  successBg: "#e8f7ec",
  successBorder: "#a9e6bb",
  successText: "#15803d",
  warnBg: "#fff6df",
  warnBorder: "#f0d68a",
  warnText: "#7a4e00",
  infoBg: "#e6f0ff",
  infoBorder: "#9fc4fb",
  infoText: "#5066a1",
  dateIconInvert: "0",
  titleShadow: "none",
};

function getContrastText(hex) {
  if (!hex) return "var(--surface-sunken)";
  let c = hex.replace("#", "");
  if (c.length === 3)
    c = c
      .split("")
      .map((ch) => ch + ch)
      .join("");
  if (c.length !== 6) return "var(--surface-sunken)";
  const r = parseInt(c.substr(0, 2), 16),
    g = parseInt(c.substr(2, 2), 16),
    b = parseInt(c.substr(4, 2), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? "#0a0a0a" : "#f5f5f5";
}

const THEME_PRESETS = [
  {
    name: "Default Dark",
    accentPreview: "#f5a623",
    theme: { ...DEFAULT_THEME },
  },
  { name: "Light", accentPreview: "#2563eb", theme: { ...LIGHT_THEME } },
];

const FONT_OPTIONS = [
  { label: "Monospace (Classic)", value: "'Courier New', monospace" },
  {
    label: "Sans Serif (Clean)",
    value: "system-ui, -apple-system, sans-serif",
  },
  { label: "Serif (Elegant)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Rounded (Soft)", value: "'Trebuchet MS', Verdana, sans-serif" },
  { label: "Segoe (Modern)", value: "'Segoe UI', Tahoma, sans-serif" },
  { label: "Tahoma (Compact)", value: "Tahoma, Geneva, sans-serif" },
  { label: "Verdana (Wide)", value: "Verdana, Geneva, sans-serif" },
  {
    label: "Condensed (Technical)",
    value: "'Arial Narrow', Arial, sans-serif",
  },
  {
    label: "Impact (Bold Display)",
    value: "Impact, 'Arial Black', sans-serif",
  },
];

const FONT_SIZE_OPTIONS = [
  { label: "Small", value: "13" },
  { label: "Medium (Default)", value: "14" },
  { label: "Large", value: "15" },
  { label: "Extra Large", value: "16" },
];

function loadTheme() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) return { ...DEFAULT_THEME, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_THEME };
}

function applyThemeToDocument(theme) {
  const r = document.documentElement.style;
  r.setProperty("--bg0", theme.bg0);
  r.setProperty("--bg1", theme.bg1);
  r.setProperty("--bg2", theme.bg2);
  r.setProperty("--bg3", theme.bg3);
  r.setProperty("--border", theme.border);
  r.setProperty("--border-strong", theme.borderStrong);
  r.setProperty("--text-pri", theme.textPri);
  r.setProperty("--text-sec", theme.textSec);
  r.setProperty("--text-dim", theme.textDim);
  r.setProperty("--amber", theme.accent);
  r.setProperty("--fd", theme.font);
  r.setProperty("--process", theme.process);
  r.setProperty("--fm", theme.font);
  r.setProperty("--font-body", theme.font);
  r.setProperty("--font-size-base", `${theme.fontSize || "14"}px`);
  r.setProperty("--background", theme.bg0);
  r.setProperty("--foreground", theme.textPri);
  r.setProperty("--on-accent", getContrastText(theme.accent));
  r.setProperty("--on-surface", getContrastText(theme.bg3));

  r.setProperty("--card-bg", theme.cardBg);
  r.setProperty("--card-inner-bg", theme.cardInnerBg);
  r.setProperty("--overlay", theme.overlay);

  r.setProperty("--green", theme.green);
  r.setProperty("--red", theme.red);
  r.setProperty("--amber-2", theme.amber2);
  r.setProperty("--blue", theme.blue);
  r.setProperty("--cyan", theme.cyan);
  r.setProperty("--purple", theme.purple);
  r.setProperty("--on-green", getContrastText(theme.green));
  r.setProperty("--on-red", getContrastText(theme.red));

  r.setProperty("--surface-sunken", theme.surfaceSunken);
  r.setProperty("--surface-sunken-border", theme.surfaceSunkenBorder);
  r.setProperty("--danger-bg", theme.dangerBg);
  r.setProperty("--danger-border", theme.dangerBorder);
  r.setProperty("--danger-text", theme.dangerText);
  r.setProperty("--success-bg", theme.successBg);
  r.setProperty("--success-border", theme.successBorder);
  r.setProperty("--success-text", theme.successText);
  r.setProperty("--warn-bg", theme.warnBg);
  r.setProperty("--warn-border", theme.warnBorder);
  r.setProperty("--warn-text", theme.warnText);
  r.setProperty("--info-bg", theme.infoBg);
  r.setProperty("--info-border", theme.infoBorder);
  r.setProperty("--info-text", theme.infoText);
  r.setProperty("--date-icon-invert", theme.dateIconInvert);
  r.setProperty("--title-shadow", theme.titleShadow);
}

const AppearanceContext = createContext(null);

function AppearanceProvider({ children }) {
  const [theme, setTheme] = useState(loadTheme);
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const updateTheme = useCallback((patch) => {
    setTheme((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const resetTheme = useCallback(() => {
    try {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {}
    setTheme({ ...DEFAULT_THEME });
  }, []);

  return (
    <AppearanceContext.Provider value={{ theme, updateTheme, resetTheme }}>
      {children}
    </AppearanceContext.Provider>
  );
}

function useAppearance() {
  const ctx = useContext(AppearanceContext);
  if (!ctx)
    throw new Error("useAppearance must be used within AppearanceProvider");
  return ctx;
}

function ColorField({ label, value, onChange }) {
  return (
    <div>
      <label>{label}</label>
      <div
        style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 5 }}
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: 42,
            height: 36,
            padding: 2,
            margin: 0,
            cursor: "pointer",
          }}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ margin: 0 }}
        />
      </div>
    </div>
  );
}

function AppearanceModal({ onClose }) {
  const { theme, updateTheme, resetTheme } = useAppearance();
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9000,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 480,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
              }}
            >
              Appearance
            </div>
            <div
              style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}
            >
              Customize {getDeptLabel()} View
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "8px 12px",
              background: "var(--bg3)",
              color: "var(--on-surface)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            background: "var(--bg2)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: 14,
          }}
        >
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 8,
            }}
          >
            Live Preview
          </div>
          <div
            style={{
              background: "var(--bg2)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                fontFamily: "var(--fm)",
                fontSize: 15,
                fontWeight: 800,
                color: "var(--amber)",
              }}
            >
              JOB-0001
            </div>
            <div
              style={{
                fontFamily: "var(--font-body)",
                fontSize: "var(--font-size-base)",
                color: "var(--text-pri)",
              }}
            >
              Sample Customer Name
            </div>
            <div style={{ fontSize: 12, color: "var(--text-sec)" }}>
              Secondary text example
            </div>
            <button
              style={{
                padding: "8px 14px",
                background: "var(--amber)",
                color: "var(--on-accent)",
                borderRadius: 6,
                fontWeight: 800,
                fontSize: 13,
                width: "fit-content",
              }}
            >
              Sample Button
            </button>
          </div>
        </div>

        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 8,
            }}
          >
            Quick Themes
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
              gap: 8,
            }}
          >
            {THEME_PRESETS.map((p) => (
              <button
                key={p.name}
                onClick={() => updateTheme(p.theme)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 12px",
                  borderRadius: 8,
                  background: p.theme.bg1,
                  border: `1px solid ${p.theme.border}`,
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    background: p.accentPreview,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: p.theme.textPri,
                  }}
                >
                  {p.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 8,
            }}
          >
            Custom Colors
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
              gap: 12,
            }}
          >
            <ColorField
              label="Page Background"
              value={theme.bg0}
              onChange={(v) => updateTheme({ bg0: v, bg1: v })}
            />
            <ColorField
              label="Card Background"
              value={theme.bg2}
              onChange={(v) => updateTheme({ bg2: v, bg3: v })}
            />
            <ColorField
              label="Border Color"
              value={theme.border}
              onChange={(v) => updateTheme({ border: v })}
            />
            <ColorField
              label="Accent Color"
              value={theme.accent}
              onChange={(v) => updateTheme({ accent: v })}
            />
            <ColorField
              label="Primary Text"
              value={theme.textPri}
              onChange={(v) => updateTheme({ textPri: v })}
            />
            <ColorField
              label="Secondary Text"
              value={theme.textSec}
              onChange={(v) => updateTheme({ textSec: v })}
            />
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
            gap: 12,
          }}
        >
          <div>
            <label>Font Style</label>
            <select
              value={theme.font}
              onChange={(e) => updateTheme({ font: e.target.value })}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Text Size</label>
            <select
              value={theme.fontSize}
              onChange={(e) => updateTheme({ fontSize: e.target.value })}
            >
              {FONT_SIZE_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            cursor: "pointer",
            textTransform: "none",
            letterSpacing: 0,
            fontSize: 13,
          }}
        >
          <input
            type="checkbox"
            checked={theme.snow !== false}
            onChange={(e) => updateTheme({ snow: e.target.checked })}
            style={{ width: 16, height: 16, margin: 0 }}
          />
          ❄ Falling snow (December)
        </label>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={resetTheme}
            style={{
              flex: 1,
              padding: "11px 0",
              background: "var(--bg3)",
              color: "var(--on-surface)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            ↺ Reset to Default
          </button>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              padding: "11px 0",
              background: "var(--amber)",
              color: "var(--on-accent)",
              borderRadius: 8,
              fontWeight: 800,
            }}
          >
            ✓ Done
          </button>
        </div>
        <div
          style={{ fontSize: 11, color: "var(--text-dim)", lineHeight: 1.5 }}
        >
          Saved for this station/device only - won't affect other departments.
        </div>
      </div>
    </div>
  );
}

function AppearanceButton({ isMobile, forceLabel = false }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Appearance"
        style={{
          padding: forceLabel
            ? "12px 14px"
            : isMobile
              ? "6px 10px"
              : "8px 14px",
          width: forceLabel ? "100%" : "auto",
          background: "var(--bg3)",
          color: "var(--text-sec)",
          border: "1px solid var(--border)",
          borderRadius: 6,
          fontWeight: 700,
          fontSize: forceLabel ? 14 : isMobile ? 11 : 13,
          display: "flex",
          alignItems: "center",
          gap: forceLabel ? 10 : 6,
        }}
      >
        <Palette size={14} />
        {forceLabel && "Appearance"}
      </button>
      {open && <AppearanceModal onClose={() => setOpen(false)} />}
    </>
  );
}

// ── Professional preview modal ──────────────────────────────────────
function ThankYouCardViewModal({ card, onClose }) {
  const isMobile = useIsMobile();
  const machineLabel = {
    GREEN_2: "Green II",
    GREEN_3: "Green III",
    GREEN_3_NEW: "Green IV",
  };
  const createdDate = parseUTC(card.created_at);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9600,
        padding: isMobile ? 0 : 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          background: "var(--card-bg)",
          border: "4px solid var(--amber)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          maxHeight: isMobile ? "92dvh" : "88vh",
          overflowY: "auto",
        }}
      >
        <div
          style={{
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-dim)",
                  textTransform: "uppercase",
                  letterSpacing: ".12em",
                  marginBottom: 4,
                }}
              >
                <Gift size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
                Thank You Card
              </div>
              {card.job_no && (
                <div
                  style={{
                    fontFamily: "var(--fm)",
                    fontSize: 20,
                    color: "var(--amber)",
                    fontWeight: 800,
                    letterSpacing: ".04em",
                  }}
                >
                  {card.job_no}
                </div>
              )}
              <div
                style={{
                  fontSize: 17,
                  fontWeight: 700,
                  color: "var(--text-pri)",
                  marginTop: card.job_no ? 2 : 0,
                }}
              >
                {card.customer}
              </div>
              {card.couple_name && (
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--text-sec)",
                    marginTop: 2,
                  }}
                >
                  {card.couple_name}
                </div>
              )}
            </div>
            <button
              onClick={onClose}
              style={{
                padding: "6px 10px",
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 6,
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ height: 1, background: "var(--border)" }} />

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <Chip
              label="Machine"
              value={machineLabel[card.machine] || card.machine}
              accent="#3b82f6"
            />
            <Chip label="Size" value={card.size} accent="#a855f7" />
            <Chip
              label="Quantity"
              value={`× ${card.quantity}`}
              accent="#06b6d4"
            />
          </div>

          <div
            style={{
              background: "var(--bg2)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "8px 14px",
                background: "var(--bg3)",
                borderBottom: "1px solid var(--border)",
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: ".1em",
                textTransform: "uppercase",
                color: "var(--text-sec)",
              }}
            >
              Price Breakdown
            </div>
            <div
              style={{
                padding: "12px 14px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 13,
                }}
              >
                <span style={{ color: "var(--text-sec)" }}>Unit Price</span>
                <span style={{ fontWeight: 700, color: "var(--text-pri)" }}>
                  Rs. {card.price}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 13,
                }}
              >
                <span style={{ color: "var(--text-sec)" }}>Quantity</span>
                <span style={{ fontWeight: 700, color: "var(--text-pri)" }}>
                  × {card.quantity}
                </span>
              </div>
              <div
                style={{
                  height: 1,
                  background: "var(--border)",
                  margin: "2px 0",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: ".06em",
                    color: "var(--text-pri)",
                  }}
                >
                  Total
                </span>
                <span
                  style={{
                    fontFamily: "var(--fm)",
                    fontSize: 21,
                    fontWeight: 900,
                    color: "var(--amber)",
                  }}
                >
                  Rs. {card.total_price}
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "var(--bg3)",
              borderRadius: 6,
              padding: "10px 14px",
            }}
          >
            <span
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".08em",
              }}
            >
              Date Recorded
            </span>
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "var(--text-pri)",
              }}
            >
              {createdDate?.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
              {" · "}
              {createdDate?.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Edit modal ───────────────────────────────────────────────────────
function ThankYouCardEditModal({ card, onClose, onSaved, addToast }) {
  const isMobile = useIsMobile();
  const [jobNo, setJobNo] = useState(card.job_no || "");
  const [customer, setCustomer] = useState(card.customer);
  const [coupleName, setCoupleName] = useState(card.couple_name || "");
  const [machine, setMachine] = useState(card.machine);
  const [size, setSize] = useState(card.size);
  const [quantity, setQuantity] = useState(String(card.quantity));
  const [price, setPrice] = useState(String(card.price));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const qtyNum = Number(quantity) || 0;
  const priceNum = Number(price) || 0;

  async function save() {
    if (!customer.trim() || !machine || !size || qtyNum <= 0 || !price) return;
    setSaving(true);
    setError("");
    try {
      await api.updateThankYouCard(card.id, {
        job_no: jobNo.trim() || null,
        customer: customer.trim(),
        couple_name: coupleName.trim() || null,
        machine,
        size: size.trim(),
        quantity: qtyNum,
        price: priceNum,
      });
      addToast?.("✓ Thank you card updated.", "success");
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
      addToast?.(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9700,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 480,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Edit Thank You Card
        </div>

        <div>
          <label>
            Job No{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <input
            value={jobNo}
            onChange={(e) => setJobNo(e.target.value)}
            placeholder="e.g. JOB-0012"
          />
        </div>
        <div>
          <label>Photographer / Studio *</label>
          <input
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
          />
        </div>
        <div>
          <label>Couple Name</label>
          <input
            value={coupleName}
            onChange={(e) => setCoupleName(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div>
          <label>Machine *</label>
          <select value={machine} onChange={(e) => setMachine(e.target.value)}>
            {TYC_MACHINES_UI.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="r-grid-3">
          <div>
            <label>Size *</label>
            <select value={size} onChange={(e) => setSize(e.target.value)}>
              {THANK_U_CARDS_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Quantity *</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div>
            <label>Unit Price (Rs.) *</label>
            <input
              type="number"
              min="0"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
        </div>

        {qtyNum > 0 && priceNum > 0 && (
          <div
            style={{
              background: "#807a7a",
              border: "1px solid var(--border)",
              borderRadius: 6,
              padding: "10px 14px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              style={{
                fontSize: 12,
                color: "var(--text-pri)",
                textTransform: "uppercase",
                letterSpacing: ".06em",
                fontWeight: 700,
              }}
            >
              Total Price
            </span>
            <span
              style={{
                fontFamily: "var(--fm)",
                fontSize: 18,
                fontWeight: 900,
                color: "var(--text-pri)",
              }}
            >
              Rs. {qtyNum * priceNum}
            </span>
          </div>
        )}

        {error && (
          <div style={{ fontSize: 12, color: "var(--red)" }}>⚠ {error}</div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            {saving ? "Saving…" : "✓ Save Changes"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Row: click to preview, edit/delete within 24h ───────────────────
function ThankYouCardRow({ card, onChanged, addToast }) {
  const [viewing, setViewing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  function createdMs() {
    const s = card.created_at;
    return new Date(s.endsWith("Z") ? s : s + "Z").getTime();
  }
  const WINDOW_MS = 24 * 3600 * 1000;
  const remaining = WINDOW_MS - (now - createdMs());
  const withinWindow = remaining > 0;

  async function del(e) {
    e.stopPropagation();
    if (
      !window.confirm(
        `Delete this thank you card for ${card.customer} (× ${card.quantity})?`,
      )
    )
      return;
    try {
      await api.deleteThankYouCard(card.id);
      addToast?.("Thank you card deleted.", "info");
      onChanged();
    } catch (err) {
      addToast?.(err.message, "error");
    }
  }

  function fmtRemaining() {
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    return `${h}h ${m}m left to edit`;
  }

  const machineLabel = {
    GREEN_2: "Green II",
    GREEN_3: "Green III",
    GREEN_3_NEW: "Green IV",
  };

  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <button
        onClick={() => setViewing(true)}
        style={{
          width: "100%",
          padding: "8px 10px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          textAlign: "left",
          background: "transparent",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{ fontSize: 12, fontWeight: 700, color: "var(--text-pri)" }}
          >
            {card.job_no && (
              <span style={{ color: "var(--amber)", marginRight: 6 }}>
                {card.job_no}
              </span>
            )}
            {card.customer}
          </div>
          {card.couple_name && (
            <div style={{ fontSize: 11, color: "var(--text-sec)" }}>
              {card.couple_name}
            </div>
          )}
          <div style={{ fontSize: 10, color: "var(--text-dim)", marginTop: 2 }}>
            {machineLabel[card.machine] || card.machine} · {card.size} · ×{" "}
            {card.quantity}
          </div>
        </div>
        <div
          style={{
            fontFamily: "var(--fm)",
            fontWeight: 800,
            color: "var(--amber)",
            flexShrink: 0,
          }}
        >
          Rs. {card.total_price}
        </div>
      </button>

      {withinWindow && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "0 10px 8px",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
            {fmtRemaining()}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setEditing(true);
              }}
              style={{
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--bg3)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
              }}
            >
              <Pen size={11} />
            </button>
            <button
              onClick={del}
              style={{
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--danger-bg)",
                color: "var(--red)",
                border: "1px solid var(--red)",
              }}
            >
              <Trash size={11} />
            </button>
          </div>
        </div>
      )}

      {viewing && (
        <ThankYouCardViewModal card={card} onClose={() => setViewing(false)} />
      )}
      {editing && (
        <ThankYouCardEditModal
          card={card}
          onClose={() => setEditing(false)}
          onSaved={onChanged}
          addToast={addToast}
        />
      )}
    </div>
  );
}

const TYC_MACHINES_UI = [
  { value: "GREEN_2", label: "Green II" },
  { value: "GREEN_3", label: "Green III" },
  { value: "GREEN_3_NEW", label: "Green IV" },
];

function ThankYouCardModal({ onClose }) {
  const [tab, setTab] = useState("new");
  const isMobile = useIsMobile();

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9300,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 520,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
                marginBottom: 4,
              }}
            >
              Thank You Cards
            </div>
            <div
              style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}
            >
              {tab === "new" ? "New Entry" : "History"}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "8px 12px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: "flex", gap: 4 }}>
          <button
            onClick={() => setTab("new")}
            style={{
              flex: 1,
              padding: "8px 0",
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 6,
              background: tab === "new" ? "var(--amber)" : "var(--bg3)",
              color: tab === "new" ? "#000" : "var(--text-sec)",
            }}
          >
            + New
          </button>
          <button
            onClick={() => setTab("history")}
            style={{
              flex: 1,
              padding: "8px 0",
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 6,
              background: tab === "history" ? "var(--amber)" : "var(--bg3)",
              color: tab === "history" ? "#000" : "var(--text-sec)",
            }}
          >
            Today / History
          </button>
        </div>

        {tab === "new" ? (
          <ThankYouCardForm onClose={onClose} />
        ) : (
          <ThankYouCardHistory />
        )}
      </div>
    </div>
  );
}

function ThankYouCardForm({ onClose }) {
  const [jobNo, setJobNo] = useState("");
  const [customer, setCustomer] = useState("");
  const [knownNames, setKnownNames] = useState([]);
  const [showNewName, setShowNewName] = useState(false);
  const [coupleName, setCoupleName] = useState("");
  const [machine, setMachine] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => slDateStr(new Date()));
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [showCal, setShowCal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    api
      .knownThankYouNames()
      .then((d) => setKnownNames(d.names || []))
      .catch(() => {});
  }, []);

  const qtyNum = Number(quantity) || 0;
  const priceNum = Number(price) || 0;
  const totalPrice = qtyNum * priceNum;
  const isToday = selectedDate === slDateStr(new Date());
  const canSubmit =
    customer.trim() && machine && size && qtyNum > 0 && price && !saving;

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!canSubmit) return;
    setSaving(true);
    try {
      await api.createThankYouCard({
        customer: customer.trim(),
        couple_name: coupleName.trim() || undefined,
        machine,
        size: size.trim(),
        quantity: qtyNum,
        price: priceNum,
        date: selectedDate,
        job_no: jobNo.trim() || undefined,
      });
      setSuccess(true);
      setTimeout(onClose, 1100);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div>
        <label>
          Job No{" "}
          <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
            (optional)
          </span>
        </label>
        <input
          value={jobNo}
          onChange={(e) => setJobNo(e.target.value)}
          placeholder="e.g. JOB-0012"
        />
      </div>
      <div>
        <label>Photographer / Studio *</label>
        {knownNames.length > 0 && !showNewName ? (
          <select
            value={knownNames.includes(customer) ? customer : ""}
            onChange={(e) => {
              if (e.target.value === "__new__") {
                setShowNewName(true);
                setCustomer("");
              } else setCustomer(e.target.value);
            }}
          >
            <option value="">-- Select name --</option>
            {knownNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="__new__">+ Type a new name</option>
          </select>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Studio name"
              autoFocus
              style={{ flex: 1 }}
            />
            {knownNames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowNewName(false);
                  setCustomer("");
                }}
                style={{
                  padding: "0 10px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                ← Back
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <label>
          Couple Name{" "}
          <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
            (optional)
          </span>
        </label>
        <input
          value={coupleName}
          onChange={(e) => setCoupleName(e.target.value)}
          placeholder="Optional"
        />
      </div>

      <div>
        <label>Machine *</label>
        <select value={machine} onChange={(e) => setMachine(e.target.value)}>
          <option value="">-- Select machine --</option>
          {TYC_MACHINES_UI.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <div className="r-grid-3">
        <div>
          <label>Size *</label>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            <option value="">-- Select --</option>
            {THANK_U_CARDS_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Quantity *</label>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="1"
          />
        </div>
        <div>
          <label>Unit Price (Rs.) *</label>
          <input
            type="number"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="e.g. 250"
          />
        </div>
      </div>

      {qtyNum > 0 && priceNum > 0 && (
        <div
          style={{
            background: "#807a7a",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: "var(--text-pri)",
              textTransform: "uppercase",
              letterSpacing: ".06em",
              fontWeight: 700,
            }}
          >
            Total Price
          </span>
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 18,
              fontWeight: 900,
              color: "var(--text-pri)",
            }}
          >
            Rs. {totalPrice}
          </span>
        </div>
      )}

      <div>
        <label>Date</label>
        <button
          type="button"
          onClick={() => setShowCal((p) => !p)}
          style={{
            width: "100%",
            textAlign: "left",
            padding: "9px 12px",
            background: "var(--bg3)",
            color: "var(--text-pri)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 14,
          }}
        >
          <Calendar size={14} />
          {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
          {isToday && (
            <span
              style={{
                fontSize: 10,
                color: "var(--green)",
                marginLeft: "auto",
              }}
            >
              TODAY
            </span>
          )}
        </button>
        {showCal && (
          <div style={{ marginTop: 8 }}>
            <EntryCalendar
              year={calYear}
              month={calMonth}
              onYearMonth={(y, m) => {
                setCalYear(y);
                setCalMonth(m);
              }}
              dotDays={{}}
              selectedDate={selectedDate}
              onSelect={setSelectedDate}
              onAfterSelect={() => setShowCal(false)}
              accent="var(--amber)"
            />
          </div>
        )}
      </div>

      {error && (
        <div style={{ fontSize: 12, color: "var(--red)" }}>⚠ {error}</div>
      )}
      {success && (
        <div
          style={{
            fontSize: 13,
            color: "var(--green)",
            fontWeight: 700,
            textAlign: "center",
          }}
        >
          ✓ Saved!
        </div>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        style={{
          padding: "13px 0",
          background: canSubmit ? "var(--amber)" : "var(--bg3)",
          color: canSubmit ? "#000" : "var(--text-dim)",
          borderRadius: 8,
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        {saving ? "Saving…" : "✓ Save Card"}
      </button>
    </form>
  );
}

function ThankYouCardHistory() {
  const { toasts, add } = useToast();
  const [machine, setMachine] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => slDateStr(new Date()));
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .thankYouCardDates(calYear, calMonth, machine)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [calYear, calMonth, machine]);

  useEffect(() => {
    setPage(1);
  }, [selectedDate, machine]);

  const reload = useCallback(() => {
    setLoading(true);
    api
      .thankYouCards(machine, selectedDate, page)
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [machine, selectedDate, page]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <label>Machine</label>
        <select value={machine} onChange={(e) => setMachine(e.target.value)}>
          <option value="">All Machines</option>
          {TYC_MACHINES_UI.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <EntryCalendar
        year={calYear}
        month={calMonth}
        onYearMonth={(y, m) => {
          setCalYear(y);
          setCalMonth(m);
        }}
        dotDays={dotDays}
        selectedDate={selectedDate}
        onSelect={setSelectedDate}
        accent="var(--amber)"
      />

      {data && (
        <div
          style={{
            background: "var(--bg3)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
            {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
            })}{" "}
            total
          </span>
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 20,
              fontWeight: 900,
              color: "var(--amber)",
            }}
          >
            {data.total}
          </span>
        </div>
      )}

      {loading && (
        <div
          style={{
            textAlign: "center",
            padding: "16px 0",
            color: "var(--text-dim)",
            fontSize: 12,
          }}
        >
          Loading…
        </div>
      )}
      {!loading && data?.cards?.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "16px 0",
            color: "var(--text-dim)",
            fontSize: 12,
          }}
        >
          No thank you cards on this day.
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {data?.cards?.map((c) => (
          <ThankYouCardRow
            key={c.id}
            card={c}
            onChanged={reload}
            addToast={add}
          />
        ))}
      </div>
      {data && data.pages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            style={{
              padding: "5px 10px",
              background: "var(--bg2)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            ◀
          </button>
          <span
            style={{
              fontSize: 12,
              color: "var(--text-dim)",
              fontFamily: "var(--fm)",
            }}
          >
            {page} / {data.pages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
            disabled={page === data.pages}
            style={{
              padding: "5px 10px",
              background: "var(--bg2)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            ▶
          </button>
        </div>
      )}
      <ToastStack toasts={toasts} />
    </div>
  );
}

function ThankYouCardButton({ isMobile, forceLabel = false }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Thank You Card"
        style={{
          padding: forceLabel
            ? "12px 14px"
            : isMobile
              ? "6px 10px"
              : "8px 14px",
          width: forceLabel ? "100%" : "auto",
          background: "var(--bg3)",
          color: "var(--amber)",
          border: "1px solid var(--amber)",
          borderRadius: 6,
          fontWeight: 700,
          fontSize: forceLabel ? 14 : isMobile ? 11 : 13,
          display: "flex",
          alignItems: "center",
          gap: forceLabel ? 10 : 6,
        }}
      >
        <Gift size={14} />
        {(!isMobile || forceLabel) &&
          (forceLabel ? "Thank You Card" : "ThankUcard")}
      </button>
      {open && <ThankYouCardModal onClose={() => setOpen(false)} />}
    </>
  );
}
function slDateStr(date) {
  // Shift any Date into Sri Lanka's calendar day (UTC+5:30), regardless
  // of what timezone the viewing device is set to.
  const SL_OFFSET_MS = (5 * 60 + 30) * 60000;
  return new Date(date.getTime() + SL_OFFSET_MS).toISOString().slice(0, 10);
}

// ── Snow effect (December) ────────────────────────────────────────────────────
// Set FORCE_SNOW = true to show snow in any month (useful for testing).
const FORCE_SNOW = false;
const isSnowSeason = () => FORCE_SNOW || new Date().getMonth() === 11; // 11 = December

function SnowEffect() {
  const { theme } = useAppearance();
  const canvasRef = useRef(null);
  const isLight = theme.name === "light";
  const enabled = theme.snow !== false && isSnowSeason();

  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0, h = 0, raf = null, flakes = [];

    function makeFlake(randomY = true) {
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -10,
        r: Math.random() * 2.6 + 0.8,        // radius
        s: Math.random() * 0.9 + 0.4,        // fall speed
        d: Math.random() * 0.6 - 0.3,        // sideways drift
        p: Math.random() * Math.PI * 2,      // sway phase
        o: Math.random() * 0.4 + 0.5,        // opacity
      };
    }

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = w <= 640 ? 45 : 90;
      flakes = Array.from({ length: count }, () => makeFlake(true));
    }

    function frame() {
      ctx.clearRect(0, 0, w, h);
      if (isLight) {
        ctx.shadowBlur = 3;
        ctx.shadowColor = "rgba(60,80,120,.55)";
      } else {
        ctx.shadowBlur = 0;
      }
      for (const f of flakes) {
        f.p += 0.015;
        f.y += f.s;
        f.x += f.d + Math.sin(f.p) * 0.5;
        if (f.y > h + 10 || f.x < -10 || f.x > w + 10) {
          Object.assign(f, makeFlake(false), { x: Math.random() * w });
        }
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,255,255,${f.o})`;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }

    function onVis() {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = null;
      } else if (!raf) {
        raf = requestAnimationFrame(frame);
      }
    }

    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled, isLight]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        pointerEvents: "none", // never blocks clicks
        zIndex: 7000,          // above page content, below modals/toasts
      }}
    />
  );
}

// ── Router ────────────────────────────────────────────────────────────────────
function getPage() {
  const p = window.location.pathname;
  if (p === "/track") return { page: "track" };
  if (p === "/entry") return { page: "entry" };
  if (p === "/history") return { page: "history" };
  if (p === "/analytics") return { page: "analytics" };
  if (p === "/damages") return { page: "damages" };
  if (p === "/papers") return { page: "papers" };
  if (p === "/admin/date-fix") return { page: "date-fix" };
  if (p === "/admin/fix-jobcard") return { page: "fix-jobcard" };
  if (p === "/admin/chat") return { page: "admin-chat" };
  if (p === "/boxmaker") return { page: "boxmaker" };
  if (p === "/manage") return { page: "manage" };
  const md = p.match(/^\/station\/([\w]+)\/damages$/);
  if (md) return { page: "damages", dept: md[1] };
  const m = p.match(/^\/station\/([\w]+)$/);
  if (m) return { page: "station", dept: m[1] };
  return { page: "dashboard" };
}

function navigate(path) {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// ── Nav items (admin dashboard only) ─────────────────────────────────────────
const NAV_ITEMS = [
  { label: "Dashboard", path: "/", accent: "var(--amber)" },
  { label: "Entry", path: "/entry", accent: "var(--amber)" },
  { label: "Printing", path: "/station/printing", accent: "#3b82f6" },
  { label: "Laminating", path: "/station/laminating", accent: "#06b6d4" },
  { label: "Laser Cut", path: "/station/laser_cutting", accent: "#a855f7" },
  { label: "Binding", path: "/station/binding", accent: "#22c55e" },
  { label: "Box List", path: "/boxmaker", accent: "#f59e0b" },
  { label: "Damages", path: "/damages", accent: "var(--red)" },
  { label: "Papers", path: "/papers", accent: "#3b82f6" },
  { label: "Fix Dates", path: "/admin/date-fix", accent: "var(--red)" },
  { label: "Fix Job Card", path: "/admin/fix-jobcard", accent: "var(--red)" },
  { label: "Chat", path: "/admin/chat", accent: "var(--purple)" },
];

const SUPERVISOR_HIDDEN = [
  "/admin/date-fix",
  "/admin/fix-jobcard",
  "/admin/chat",
];
const VISIBLE_NAV_ITEMS = IS_SUPERVISOR
  ? NAV_ITEMS.filter((i) => !SUPERVISOR_HIDDEN.includes(i.path))
  : NAV_ITEMS;

// ── Toast ─────────────────────────────────────────────────────────────────────
function useToast() {
  const [toasts, setToasts] = useState([]);
  const add = useCallback((msg, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);
  return { toasts, add };
}

function ToastStack({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div
      style={{
        position: "fixed",
        bottom: 22,
        right: 22,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {toasts.map((t) => {
        const c =
          { success: "var(--green)", error: "var(--red)", info: "var(--blue)" }[
            t.type
          ] || "var(--border)";
        return (
          <div
            key={t.id}
            className="si"
            style={{
              background: "var(--bg2)",
              border: `1px solid ${c}`,
              borderLeft: `4px solid ${c}`,
              borderRadius: 8,
              padding: "11px 16px",
              minWidth: 260,
              boxShadow: "0 4px 20px rgba(0,0,0,.5)",
              fontSize: 14,
              color: "var(--text-pri)",
            }}
          >
            {t.msg}
          </div>
        );
      })}
    </div>
  );
}

// ── Expiry badge ──────────────────────────────────────────────────────────────
function ExpiryBadge({ completedAt }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);
  if (!completedAt) return null;
  const remaining = parseUTC(completedAt).getTime() + 24 * 3600000 - Date.now();
  if (remaining <= 0) return null;
  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const isUrgent = remaining < 4 * 3600000;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 700,
        fontFamily: "var(--fm)",
        background: isUrgent ? "#2a0a00" : "var(--bg3)",
        color: isUrgent ? "var(--danger-text)" : "var(--text-dim)",
        border: `1px solid ${isUrgent ? "var(--danger-border)" : "var(--border)"}`,
      }}
    >
      {h}h {m}m
    </span>
  );
}

// ── Delay reason modal ────────────────────────────────────────────────────────
function DelayReasonModal({ job, dept, onClose, onSaved, addToast }) {
  const [presets, setPresets] = useState([]);
  const [custom, setCustom] = useState("");
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  const existingLog = job.logs?.find(
    (l) => l.department === dept && !l.exited_at && l.delay_reason,
  );
  useEffect(() => {
    api
      .presetReasons(dept)
      .then((d) => setPresets(d.reasons || []))
      .catch(() => {});
    if (existingLog?.delay_reason) setCustom(existingLog.delay_reason);
  }, [dept]);
  async function save(reason) {
    if (!reason.trim()) return;
    setSaving(true);
    try {
      await api.setReason(job.id, dept, reason);
      addToast(`✓ Reason saved for Job #${job.job_no}`, "success");
      onSaved();
      onClose();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }
  const deptLabel =
    {
      PRINTING: "Printing",
      LAMINATING: "Laminating",
      LASER_CUTTING: "Laser Cutting",
      BINDING: "Binding",
    }[dept] || dept;
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9000,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg2)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 480,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 12,
              color: "var(--red)",
              letterSpacing: ".1em",
              textTransform: "uppercase",
              marginBottom: 4,
            }}
          >
            DELAY REASON - {deptLabel}
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--amber)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {job.customer}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 8,
            }}
          >
            Quick Select
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {presets
              .filter((p) => p !== "Other")
              .map((p) => (
                <button
                  key={p}
                  onClick={() => save(p)}
                  disabled={saving}
                  style={{
                    padding: "5px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 4,
                    background: custom === p ? "var(--amber)" : "var(--bg3)",
                    color: custom === p ? "var(--bg0)" : "var(--text-sec)",
                    border: `1px solid ${custom === p ? "var(--amber)" : "var(--border)"}`,
                  }}
                >
                  {p}
                </button>
              ))}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 6,
            }}
          >
            Custom Reason
          </div>
          <textarea
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Type custom reason here…"
            rows={3}
            style={{
              width: "100%",
              resize: "vertical",
              boxSizing: "border-box",
            }}
          />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => save(custom)}
            disabled={saving || !custom.trim()}
            style={{
              flex: 1,
              padding: "11px 0",
              fontWeight: 800,
              fontSize: 14,
              borderRadius: 6,
              background: custom.trim() ? "var(--amber)" : "var(--bg3)",
              color: custom.trim() ? "var(--bg0)" : "var(--text-dim)",
            }}
          >
            {saving ? "Saving…" : "✓ Save Reason"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "11px 18px",
              fontWeight: 700,
              fontSize: 14,
              borderRadius: 6,
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Payment edit modal ────────────────────────────────────────────────────────
function PaymentEditModal({ job, onClose, onSaved, addToast }) {
  const [name, setName] = useState(job.payment_by || "");
  const [knownNames, setKnown] = useState([]);
  const [showNew, setShowNew] = useState(!job.payment_by);
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    api
      .knownPaymentNames()
      .then((d) => setKnown(d.names || []))
      .catch(() => {});
  }, []);

  function handleName(e) {
    setName(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()));
  }

  async function save() {
    const finalName = name.trim();
    if (!finalName) return;
    setSaving(true);
    try {
      await api.updatePayment(job.id, finalName);
      addToast?.(`✓ Payment recorded for #${job.job_no}`, "success");
      onSaved?.(finalName.replace(/\b\w/g, (c) => c.toUpperCase()));
      onClose();
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9100,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 420,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 4,
            }}
          >
            Payment Taken By
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--amber)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {job.customer}
          </div>
        </div>
        <div>
          <label>Payment taken by *</label>
          {knownNames.length > 0 && !showNew ? (
            <select
              value={knownNames.includes(name) ? name : ""}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setShowNew(true);
                  setName("");
                } else setName(e.target.value);
              }}
              style={{ margin: 0 }}
            >
              <option value="">-- Select name --</option>
              {knownNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              <option value="__new__">+ Type a new name</option>
            </select>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={name}
                onChange={handleName}
                placeholder="Enter name"
                autoFocus
                style={{ flex: 1 }}
              />
              {knownNames.length > 0 && (
                <button
                  onClick={() => {
                    setShowNew(false);
                    setName("");
                  }}
                  style={{
                    padding: "0 10px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                >
                  ← Back
                </button>
              )}
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={save}
            disabled={saving || !name.trim()}
            style={{
              flex: 1,
              padding: "12px 0",
              background: name.trim() ? "var(--amber)" : "var(--bg3)",
              color: name.trim() ? "#000" : "var(--text-dim)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            {saving ? "Saving…" : "✓ Save Payment"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Payment field (display + edit - ENTRY role only) ────────────────────────
function PaymentField({ job, addToast }) {
  const [editing, setEditing] = useState(false);
  const [local, setLocal] = useState(job.payment_by || "");

  useEffect(() => {
    setLocal(job.payment_by || "");
  }, [job.payment_by]);

  const hasPayment = !!local;

  if (ROLE !== "ENTRY") {
    if (!hasPayment) return null;
    return <Chip label="Payment" value={local} accent="#16a34a" />;
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
      }}
    >
      <Chip
        label="Payment"
        value={hasPayment ? local : "Not Taken"}
        accent={hasPayment ? "#16a34a" : "#e53e3e"}
      />
      <button
        onClick={() => setEditing(true)}
        style={{
          padding: "3px 12px",
          fontSize: 12,
          fontWeight: 700,
          borderRadius: 5,
          background: hasPayment ? "var(--amber)" : "#035702",
          color: hasPayment ? "#ff0000" : "var(--text-pri)",
          border: `1px solid ${hasPayment ? "var(--border)" : "#00ff3c"}`,
        }}
      >
        {hasPayment ? "EDIT PAYMENT" : "ADD PAYMENT"}
      </button>
      {editing && (
        <PaymentEditModal
          job={job}
          onClose={() => setEditing(false)}
          onSaved={setLocal}
          addToast={addToast}
        />
      )}
    </div>
  );
}

function BoxPouchField({ job, addToast }) {
  const [editing, setEditing] = useState(false);
  const [local, setLocal] = useState(job.box_pouch_status || "");
  useEffect(() => {
    setLocal(job.box_pouch_status || "");
  }, [job.box_pouch_status]);
  if (!local) return null;
  const canEdit = ROLE === "BINDING"; // only the binding station can edit this
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
      }}
    >
      <Chip
        label="Box/Pouch"
        value={boxPouchLabel(local)}
        accent={boxPouchAccent(local)}
      />
      {canEdit && (
        <button
          onClick={() => setEditing(true)}
          style={{
            padding: "5px 12px",
            fontSize: 12,
            fontWeight: 700,
            borderRadius: 5,
            background: "var(--amber)",
            color: "var(--red)",
            border: "1px solid var(--border)",
          }}
        >
          EDIT
        </button>
      )}
      {editing && (
        <BoxPouchEditModal
          job={{ ...job, box_pouch_status: local }}
          onClose={() => setEditing(false)}
          onSaved={setLocal}
          addToast={addToast}
        />
      )}
    </div>
  );
}

function GlobalResponsiveStyles() {
  useEffect(() => {
    const id = "ilab-responsive-styles";
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `
      /* ── Mobile viewport fix ── */
      html { -webkit-text-size-adjust: 100%; }
      * { -webkit-tap-highlight-color: transparent; }
 
      /* ── Touch targets: all buttons at least 44px tall on mobile ── */
      @media (max-width: 640px) {
        button { min-height: 40px; }
        input, select, textarea { font-size: 16px !important; } /* prevents iOS zoom */
      }
 
      /* ── Responsive grid helpers ── */
      .r-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px; }
      .r-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
      .r-grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .r-grid-entry { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
 
      @media (max-width: 640px) {
        .r-grid-3, .r-grid-2, .r-grid-4, .r-grid-entry {
          grid-template-columns: 1fr !important;
        }
        .r-grid-stats {
          grid-template-columns: 1fr 1fr !important;
        }
        .r-grid-intelligence {
          grid-template-columns: 1fr !important;
        }
        .r-grid-throughput {
          grid-template-columns: 1fr 1fr !important;
        }
        .r-history-layout {
          grid-template-columns: 1fr !important;
        }
        .r-stage-row {
          grid-template-columns: 1fr 1fr !important;
        }
        .r-header-title {
          font-size: 15px !important;
          letter-spacing: .02em !important;
        }
        .r-stat-num {
          font-size: 32px !important;
        }
        .r-hide-mobile {
          display: none !important;
        }
        .r-main-pad {
          padding: 12px !important;
        }
        .r-nav-bar {
          gap: 0 !important;
          padding: 0 4px !important;
        }
        .r-nav-btn {
          padding: 0 8px !important;
          font-size: 10px !important;
        }
        .r-job-header {
          flex-direction: column !important;
          align-items: flex-start !important;
          gap: 8px !important;
        }
        .r-job-date-box {
          align-self: flex-start !important;
          flex-direction: row !important;
          align-items: center !important;
          gap: 10px !important;
          padding: 6px 12px !important;
          min-width: unset !important;
        }
        .r-bottleneck-row {
          flex-direction: column !important;
          align-items: flex-start !important;
          gap: 6px !important;
        }
        .r-goal-inner {
          flex-direction: column !important;
          align-items: center !important;
        }
        .r-history-card-header {
          flex-wrap: wrap !important;
          gap: 6px !important;
        }
        .r-station-queue-num {
          font-size: 32px !important;
        }
        .r-entry-form {
          padding: 12px !important;
        }
        /* ── Dashboard mobile font boosts ── */
        .r-dash-label {
          font-size: 12px !important;
        }
        .r-dash-section-title {
          font-size: 13px !important;
          letter-spacing: .08em !important;
        }
        .r-job-no {
          font-size: 18px !important;
        }
        .r-customer-name {
          font-size: 15px !important;
        }
        .r-chip-val {
          font-size: 13px !important;
        }
        .r-tab-btn {
          font-size: 13px !important;
        }
        .r-nav-btn {
          font-size: 11px !important;
        }
      }
 
      @media (max-width: 400px) {
        .r-grid-stats {
          grid-template-columns: 1fr !important;
        }
        .r-grid-throughput {
          grid-template-columns: 1fr 1fr !important;
        }
      }
    `;
    document.head.appendChild(style);
  }, []);
  return null;
}

function GlobalSearchBar() {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [previewJob, setPreviewJob] = useState(null); // ← compact modal
  const [viewJob, setViewJob] = useState(null); // ← full modal (opened from preview)
  const wrapRef = useRef(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!debounced) {
      setResults([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    api
      .searchJobs(debounced)
      .then((d) => {
        setResults(d.jobs || []);
        setOpen(true);
      })
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [debounced]);

  useEffect(() => {
    function handler(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target))
        setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  function pick(job) {
    setPreviewJob(job);
    setOpen(false);
    setMobileOpen(false);
    setQuery("");
  }

  function statusOf(job) {
    if (job.is_fully_completed)
      return { label: "Completed", color: "var(--green)" };
    const anyDelayed = job.logs?.some((l) => l.is_delayed && !l.exited_at);
    if (anyDelayed) return { label: "Delayed", color: "var(--red)" };
    return { label: "In Progress", color: "var(--amber)" };
  }

  const box = (
    <div
      ref={wrapRef}
      style={{ position: "relative", width: isMobile ? "100%" : 240 }}
    >
      <div style={{ position: "relative" }}>
        <Search
          size={14}
          style={{
            position: "absolute",
            left: 10,
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--text-dim)",
          }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="Search job no / customer…"
          style={{
            margin: 0,
            paddingLeft: 30,
            fontSize: 13,
            padding: "7px 10px 7px 30px",
          }}
        />
      </div>

      {open && (
        <div
          className="si"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: isMobile ? 0 : "auto",
            right: 0,
            width: isMobile ? "100%" : 320,
            maxWidth: "94vw",
            background: "var(--bg1)",
            border: "1px solid var(--amber)",
            borderRadius: 8,
            boxShadow: "0 8px 30px rgba(0,0,0,.6)",
            zIndex: 9000,
            maxHeight: 360,
            overflowY: "auto",
            padding: 6,
          }}
        >
          {loading && (
            <div
              style={{
                padding: "10px 12px",
                fontSize: 12,
                color: "var(--text-dim)",
              }}
            >
              Searching…
            </div>
          )}
          {!loading && results.length === 0 && (
            <div
              style={{
                padding: "10px 12px",
                fontSize: 12,
                color: "var(--text-dim)",
              }}
            >
              No jobs found.
            </div>
          )}
          {!loading &&
            results.map((job) => {
              const st = statusOf(job);
              return (
                <button
                  key={job.id}
                  onClick={() => pick(job)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 10px",
                    background: "transparent",
                    borderRadius: 6,
                    textAlign: "left",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: "var(--fm)",
                        fontSize: 13,
                        color: "var(--amber)",
                        fontWeight: 800,
                      }}
                    >
                      {job.job_no}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-sec)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {job.customer}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 20,
                      flexShrink: 0,
                      background: st.color + "22",
                      color: st.color,
                      border: `1px solid ${st.color}55`,
                    }}
                  >
                    {st.label}
                  </span>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );

  return (
    <>
      {isMobile ? (
        mobileOpen ? (
          <div
            style={{
              position: "fixed",
              top: 60,
              left: 0,
              right: 0,
              padding: "8px 10px",
              background: "var(--bg1)",
              borderBottom: "1px solid var(--border)",
              zIndex: 200,
              display: "flex",
              gap: 6,
            }}
          >
            <div style={{ flex: 1 }}>{box}</div>
            <button
              onClick={() => {
                setMobileOpen(false);
                setQuery("");
              }}
              style={{
                padding: "0 10px",
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 6,
              }}
            >
              ✕
            </button>
          </div>
        ) : (
          <button
            onClick={() => setMobileOpen(true)}
            title="Search jobs"
            style={{
              padding: "6px 10px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
            }}
          >
            <Search size={14} />
          </button>
        )
      ) : (
        box
      )}

      {previewJob && (
        <CompactJobPreviewModal
          job={previewJob}
          onClose={() => setPreviewJob(null)}
          onViewFull={() => {
            setViewJob(previewJob);
            setPreviewJob(null);
          }}
        />
      )}
      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={() => {}}
        />
      )}
    </>
  );
}
// ── Search bar ────────────────────────────────────────────────────────────────
function SearchBar({
  value,
  onChange,
  placeholder = "Search Job No / Studio / Couple…",
}) {
  return (
    <div style={{ position: "relative", marginBottom: 12 }}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ width: "100%", paddingLeft: 34, boxSizing: "border-box" }}
      />
      <span
        style={{
          position: "absolute",
          left: 10,
          top: "55%",
          transform: "translateY(-50%)",
          color: "var(--text-dim)",
          fontSize: 14,
        }}
      >
        <Search size={18} />
      </span>
      {value && (
        <button
          onClick={() => onChange("")}
          style={{
            position: "absolute",
            right: 6,
            top: "50%",
            transform: "translateY(-50%)",
            background: "transparent",
            border: "none",
            color: "var(--text-dim)",
            fontSize: 13,
            minHeight: "unset",
            padding: "4px 8px",
            cursor: "pointer",
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
}

function matchesSearch(job, term) {
  if (!term || !term.trim()) return true;
  const t = term.trim().toLowerCase();
  return (
    job.job_no?.toLowerCase().includes(t) ||
    job.customer?.toLowerCase().includes(t) ||
    job.couple_name?.toLowerCase().includes(t)
  );
}

// ── Compact row for completed/dispatched list ───────────────────────────────────
function CompactHistoryRow({ job, onView }) {
  return (
    <button
      onClick={() => onView(job)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 6,
        padding: "8px 10px",
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      <span
        style={{
          fontFamily: "var(--fm)",
          fontSize: 12,
          color: "var(--amber)",
          fontWeight: 800,
          minWidth: 62,
          flexShrink: 0,
        }}
      >
        {job.job_no}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "var(--text-pri)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {job.customer}
        </div>
        {job.couple_name && (
          <div
            style={{
              fontSize: 11,
              color: "var(--text-sec)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {job.couple_name}
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
        {job.print_size && (
          <Chip label="Size" value={job.print_size} accent="#3b82f6" />
        )}
        {job.print_pages && (
          <Chip label="Pages" value={job.print_pages} accent="#3b82f6" />
        )}
      </div>
    </button>
  );
}

function CompactJobPreviewModal({ job, onClose, onViewFull }) {
  const isMobile = useIsMobile();
  const [printing, setPrinting] = useState(false);
  const delayed = job.logs?.some((l) => l.is_delayed && !l.exited_at);
  const days = Math.ceil((new Date(job.dele_date) - new Date()) / 86400000);

  const stageList = [
    { label: "Print", field: "status_printing" },
    { label: "Laser", field: "status_laser_cutting" },
    { label: "Lam", field: "status_laminating" },
    { label: "Bind", field: "status_binding" },
  ];

  function stageColor(v) {
    if (v === "COMPLETED") return "#22c55e";
    if (v === "IN_PROGRESS") return "#f5a623";
    if (v === "SKIPPED") return "#666";
    return "#444";
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9200,
        padding: isMobile ? 0 : 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 18,
          width: "100%",
          maxWidth: 380,
          maxHeight: isMobile ? "80dvh" : "85vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--fm)",
                  fontSize: 17,
                  fontWeight: 800,
                  color: "var(--amber)",
                }}
              >
                {job.job_no}
              </span>
              {job.priority === "URGENT" && (
                <span
                  style={{
                    fontSize: 10,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: "var(--red)",
                    color: "#000",
                    fontWeight: 800,
                  }}
                >
                  URGENT
                </span>
              )}
              {delayed && (
                <span
                  style={{
                    fontSize: 10,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: "var(--danger-bg)",
                    color: "var(--red)",
                    fontWeight: 800,
                    border: "1px solid var(--red)",
                  }}
                >
                  DELAYED
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: "var(--text-pri)",
                marginTop: 2,
              }}
            >
              {job.customer}
            </div>
            {job.couple_name && (
              <div style={{ fontSize: 12, color: "var(--text-sec)" }}>
                {job.couple_name}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "5px 9px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            background: "var(--bg3)",
            borderRadius: 6,
            padding: "8px 12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
            Delivery
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: days < 2 ? "var(--red)" : "var(--text-pri)",
            }}
          >
            {new Date(job.dele_date).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
            })}
            {" · "}
            {days < 0
              ? `${Math.abs(days)}d overdue`
              : days === 0
                ? "Today"
                : `${days}d left`}
          </span>
        </div>

        <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
          Entered: {fmtSLDate(job.created_at)} · {fmtSLTime(job.created_at)}
          {job.is_fully_completed && job.completed_at
            ? ` · Completed: ${fmtSLDate(job.completed_at)}`
            : ""}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 6,
          }}
        >
          {stageList.map((s) => (
            <div
              key={s.label}
              style={{
                background: "var(--bg2)",
                border: `1px solid ${stageColor(job[s.field])}55`,
                borderTop: `2px solid ${stageColor(job[s.field])}`,
                borderRadius: 6,
                padding: "6px 4px",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-sec)",
                  textTransform: "uppercase",
                }}
              >
                {s.label}
              </div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: stageColor(job[s.field]),
                  marginTop: 2,
                }}
              >
                {job[s.field] === "IN_PROGRESS"
                  ? "Active"
                  : job[s.field] === "COMPLETED"
                    ? "Done"
                    : job[s.field] === "SKIPPED"
                      ? "N/A"
                      : "Pending"}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {job.print_size && (
            <Chip label="Size" value={job.print_size} accent="#3b82f6" />
          )}
          {job.album_type && <AlbumTypeBadge type={job.album_type} />}
          {job.open_return && <LocationChip movement={job.open_return} />}
          {job.payment_by && (
            <Chip label="Payment" value={job.payment_by} accent="#16a34a" />
          )}
        </div>

        {(ROLE === "ENTRY" || IS_ADMIN) && (
          <button
            onClick={() => setPrinting(true)}
            style={{
              padding: "11px 0",
              background: "var(--bg3)",
              color: "var(--cyan)",
              border: "1px solid var(--cyan)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            🖨 Print Job Card
          </button>
        )}
        {printing && (
          <PrintJobCardModal job={job} onClose={() => setPrinting(false)} />
        )}

        <button
          onClick={onViewFull}
          style={{
            padding: "11px 0",
            background: "var(--amber)",
            color: "#000",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 14,
          }}
        >
          View Full Job Card
        </button>
      </div>
    </div>
  );
}

// ── Full job card viewer modal (click a compact row to see everything) ──────────
function JobCardViewModal({ job, onClose, addToast }) {
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "stretch" : "center",
        justifyContent: "center",
        zIndex: 9500,
        overflowY: "auto",
        padding: isMobile ? 0 : "24px 16px",
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: isMobile ? "100%" : 640,
          minHeight: isMobile ? "100vh" : "auto",
          position: "relative",
          background: isMobile ? "var(--bg0)" : "transparent",
          padding: isMobile ? "0 0 40px" : 0,
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: isMobile ? "sticky" : "absolute",
            top: 0,
            right: isMobile ? 0 : -6,
            marginLeft: isMobile ? "auto" : 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            width: isMobile ? "100%" : 30,
            height: isMobile ? "auto" : 30,
            padding: isMobile ? "12px 14px" : 0,
            background: "var(--red)",
            color: "var(--text-pri)",
            border: "none",
            borderRadius: isMobile ? 0 : "50%",
            fontWeight: 800,
            zIndex: 5,
            cursor: "pointer",
          }}
        >
          ✕{isMobile && " Close"}
        </button>
        <div style={{ padding: isMobile ? "10px 10px 0" : 0 }}>
          <JobCardFull job={job} showExpiry={false} addToast={addToast} />
        </div>
      </div>
    </div>
  );
}

function DeptCompletedDropdown({
  deptKey,
  title = "Dispatched",
  accent = "var(--amber)",
  mrb = "0px",
  addToast,
  showBreakdown = false,
  forceLabel = false,
  renderTrigger, // NEW: custom element that opens the panel
  showDateFilter = false, // NEW: date picker inside the panel
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [viewJob, setViewJob] = useState(null);
  const wrapRef = useRef(null);
  const isMobile = useIsMobile();

  // NEW: date filter state (null = today)
  const [selDate, setSelDate] = useState(null);
  const [showCal, setShowCal] = useState(false);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [selDate]);

  useEffect(() => {
    api
      .stationHistory(deptKey, "", 1)
      .then((d) => setData((prev) => prev ?? d))
      .catch(() => {});
  }, [deptKey]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    api
      .stationHistory(deptKey, debouncedSearch, page, selDate || "")
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to load");
        setLoading(false);
      });
  }, [deptKey, debouncedSearch, page, open, selDate]);

  // calendar dots (days that have done jobs)
  useEffect(() => {
    if (!open || !showCal || !showDateFilter) return;
    api
      .stationHistoryDates(deptKey, calYear, calMonth)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [open, showCal, showDateFilter, deptKey, calYear, calMonth]);

  useEffect(() => {
    function handler(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target))
        setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const dateLabel = selDate
    ? new Date(selDate + "T00:00:00").toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Today";

  return (
    <div
      ref={wrapRef}
      style={{
        position: "relative",
        width: renderTrigger ? "auto" : isMobile ? "100%" : "auto",
      }}
    >
      {renderTrigger ? (
        renderTrigger({ open, toggle: () => setOpen((p) => !p) })
      ) : (
        <button
          onClick={() => setOpen((p) => !p)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: forceLabel
              ? "12px 14px"
              : isMobile
                ? "6px 10px"
                : "8px 14px",
            width: forceLabel ? "100%" : "auto",
            background: "var(--bg3)",
            color: accent,
            marginBottom: mrb,
            border: `1px solid ${accent}`,
            borderRadius: 6,
            fontWeight: 700,
            cursor: "pointer",
            fontSize: forceLabel ? 14 : isMobile ? 11 : 13,
          }}
        >
          <Calendar size={14} />
          {(!isMobile || forceLabel) && title}
          {data ? ` (${data.total})` : ""}
        </button>
      )}

      {open && (
        <div
          className="si"
          style={{
            position: isMobile ? "fixed" : "absolute",
            top: isMobile ? 70 : "calc(100% + 8px)",
            left: isMobile ? "3vw" : "auto",
            right: isMobile ? "3vw" : 0,
            zIndex: 500,
            width: isMobile ? "94vw" : showBreakdown ? 420 : 380,
            maxWidth: "94vw",
            background: "var(--bg1)",
            border: `1px solid ${accent}`,
            borderRadius: 10,
            boxShadow: "0 8px 30px rgba(0,0,0,.6)",
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            maxHeight: "80vh",
            overflowY: "auto",
          }}
        >
          {showBreakdown && (
            <AlbumTypeBreakdownPanel dept={deptKey} accent={accent} />
          )}

          {/* NEW: date filter (used by Laser Cutting) */}
          {showDateFilter && (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  onClick={() => {
                    setSelDate(null);
                    setShowCal(false);
                  }}
                  style={{
                    padding: "6px 14px",
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 4,
                    background: !selDate ? accent : "var(--bg3)",
                    color: !selDate ? "#000" : "var(--text-sec)",
                  }}
                >
                  Today
                </button>
                <button
                  onClick={() => setShowCal((p) => !p)}
                  style={{
                    padding: "6px 14px",
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 4,
                    background: selDate ? accent : "var(--bg3)",
                    color: selDate ? "#000" : "var(--text-sec)",
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Calendar size={12} />
                  {selDate ? dateLabel : "Pick a day"}
                </button>
              </div>
              {showCal && (
                <div style={{ width: "100%", maxWidth: 280 }}>
                  <EntryCalendar
                    year={calYear}
                    month={calMonth}
                    onYearMonth={(y, m) => {
                      setCalYear(y);
                      setCalMonth(m);
                    }}
                    dotDays={dotDays}
                    selectedDate={selDate || slDateStr(new Date())}
                    onSelect={setSelDate}
                    onAfterSelect={() => setShowCal(false)}
                    accent={accent}
                  />
                </div>
              )}
              {data && (
                <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {data.total} done · {dateLabel}
                </div>
              )}
            </>
          )}

          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Job No / Studio / Couple…"
          />

          {error && (
            <div
              style={{ fontSize: 12, color: "var(--red)", padding: "4px 0" }}
            >
              ⚠ {error}
            </div>
          )}
          {loading && (
            <div
              style={{
                textAlign: "center",
                padding: "16px 0",
                color: "var(--text-dim)",
                fontSize: 12,
                letterSpacing: ".08em",
              }}
            >
              LOADING…
            </div>
          )}
          {!loading && !error && data?.jobs?.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "20px 0",
                color: "var(--text-dim)",
                fontSize: 12,
                letterSpacing: ".06em",
              }}
            >
              NO {search ? "MATCHING " : ""}JOBS
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {data?.jobs?.map((job) => (
              <CompactHistoryRow key={job.id} job={job} onView={setViewJob} />
            ))}
          </div>

          {data && data.pages > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                style={{
                  padding: "5px 10px",
                  background: "var(--bg2)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                ◀
              </button>
              <span
                style={{
                  fontSize: 12,
                  color: "var(--text-dim)",
                  fontFamily: "var(--fm)",
                }}
              >
                {page} / {data.pages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                disabled={page === data.pages}
                style={{
                  padding: "5px 10px",
                  background: "var(--bg2)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                ▶
              </button>
            </div>
          )}
        </div>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
    </div>
  );
}

// ── Queue jobs dropdown (click the "JOBS IN QUEUE" box) ──────────────
function QueueJobsDropdown({ queue, accent, dept, addToast }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [viewJob, setViewJob] = useState(null);
  const wrapRef = useRef(null);
  const isMobile = useIsMobile();

  const FIELD = {
    PRINTING: "status_printing",
    LAMINATING: "status_laminating",
    LASER_CUTTING: "status_laser_cutting",
    BINDING: "status_binding",
  }[dept];

  useEffect(() => {
    function handler(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target))
        setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const filtered = queue.filter((j) => matchesSearch(j, search));
  const running = queue.filter((j) => j[FIELD] === "IN_PROGRESS").length;
  const waiting = queue.length - running;

  return (
    <div
      ref={wrapRef}
      style={{ position: "relative", width: isMobile ? "auto" : "auto" }}
    >
      {/* Trigger - same look as before, now clickable */}
      <div
        onClick={() => setOpen((o) => !o)}
        role="button"
        title="Click to see jobs in queue"
        style={{
          display: "flex",
          alignItems: "center",
          gap: isMobile ? 4 : 10,
          background: "var(--bg2)",
          border: `1px solid ${open ? accent : "var(--border)"}`,
          borderRadius: 8,
          padding: isMobile ? "3px 8px" : "2px 10px 2px 8px",
          minWidth: 0,
          cursor: "pointer",
        }}
      >
        <span
          className="r-station-queue-num"
          style={{
            fontFamily: "var(--fd)",
            fontSize: isMobile ? 18 : 50,
            fontWeight: 900,
            lineHeight: 1,
            color: queue.length > 0 ? "var(--green)" : "var(--text-dim)",
            display: "inline-block",
            textAlign: "right",
          }}
        >
          {queue.length}
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span
            style={{
              fontSize: isMobile ? 8 : 12,
              fontWeight: 800,
              color: "var(--text-pri)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            {queue.length !== 1 ? "JOBS" : "JOB"}
          </span>
          <span
            style={{
              fontSize: isMobile ? 7 : 10,
              fontWeight: 600,
              color: "var(--text-pri)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            IN QUEUE
          </span>
        </div>
        <ChevronDown
          size={14}
          style={{
            color: "var(--text-pri)",
            transition: "transform .2s ease",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </div>

      {/* Expanded panel */}
      {open && (
        <div
          className="si"
          style={{
            position: isMobile ? "fixed" : "absolute",
            top: isMobile ? 70 : "calc(100% + 8px)",
            left: isMobile ? "3vw" : 0,
            right: isMobile ? "3vw" : "auto",
            zIndex: 500,
            width: isMobile ? "94vw" : 400,
            maxWidth: "94vw",
            background: "var(--bg1)",
            border: `1px solid ${accent}`,
            borderRadius: 10,
            boxShadow: "0 8px 30px rgba(0,0,0,.6)",
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            maxHeight: "80vh",
            overflowY: "auto",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: 13,
                fontWeight: 800,
                color: "var(--text-pri)",
              }}
            >
              Jobs in Queue ({queue.length})
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: 20,
                  background: "var(--bg3)",
                  color: "#0b51f5",
                  border: "1px solid var(--border)",
                }}
              >
                Running {running}
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: 20,
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                }}
              >
                Waiting {waiting}
              </span>
            </div>
          </div>

          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Job No / Studio / Couple…"
          />

          {filtered.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "20px 0",
                color: "var(--text-dim)",
                fontSize: 12,
                letterSpacing: ".06em",
              }}
            >
              {search ? "NO MATCHING JOBS" : "✓ QUEUE CLEAR"}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filtered.map((job, idx) => {
              const isRunning = job[FIELD] === "IN_PROGRESS";
              const delayed = job.logs?.some(
                (l) => l.department === dept && l.is_delayed && !l.exited_at,
              );
              const days = Math.ceil(
                (new Date(job.dele_date) - new Date()) / 86400000,
              );
              return (
                <button
                  key={job.id}
                  onClick={() => setViewJob(job)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    background: "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderLeft: `4px solid ${
                      delayed
                        ? "var(--red)"
                        : job.priority === "URGENT"
                          ? "var(--red)"
                          : isRunning
                            ? "#f59e0b"
                            : accent
                    }`,
                    borderRadius: 6,
                    padding: "8px 10px",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--text-dim)",
                      minWidth: 18,
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}.
                  </span>
                  <span
                    style={{
                      fontFamily: "var(--fm)",
                      fontSize: 13,
                      fontWeight: 800,
                      color: "var(--amber)",
                      minWidth: 56,
                      flexShrink: 0,
                    }}
                  >
                    {job.job_no}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--text-pri)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {job.customer}
                    </div>
                    {job.couple_name && (
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-sec)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {job.couple_name}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: 10,
                        marginTop: 2,
                        fontWeight: 700,
                        color:
                          days < 2
                            ? "var(--red)"
                            : days < 5
                              ? "var(--amber)"
                              : "var(--text-dim)",
                      }}
                    >
                      Delivery{" "}
                      {new Date(job.dele_date).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                      })}
                      {days < 0
                        ? ` · ${Math.abs(days)}d overdue`
                        : days === 0
                          ? " · Today!"
                          : days === 1
                            ? " · Tomorrow"
                            : ` · ${days}d`}
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      gap: 3,
                      flexShrink: 0,
                    }}
                  >
                    {job.priority === "URGENT" && (
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: 3,
                          background: "var(--red)",
                          color: "#000",
                        }}
                      >
                        URGENT
                      </span>
                    )}
                    {delayed && (
                      <span
                        className="blink"
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: 3,
                          background: "var(--danger-bg)",
                          color: "var(--red)",
                          border: "1px solid var(--red)",
                        }}
                      >
                        LATE
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 20,
                        background: isRunning ? "#f59e0b22" : "var(--bg3)",
                        color: isRunning ? "#f59e0b" : "var(--text-sec)",
                        border: `1px solid ${isRunning ? "#f59e0b55" : "var(--border)"}`,
                      }}
                    >
                      {isRunning ? "RUNNING" : "WAITING"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
    </div>
  );
}

function useLowStockBlink() {
  const [low, setLow] = useState(false);
  const enabled = ROLE === "PRINTING" || IS_ADMIN;
  usePolling(
    () =>
      Promise.all([api.paperStockStats(), api.paperShortages()])
        .then(([d, sh]) =>
          setLow(
            (d.low_stock_sizes || []).length > 0 ||
              (ROLE === "PRINTING" && (sh.shortages || []).length > 0),
          ),
        )
        .catch(() => {}),
    30000,
    enabled,
  );
  return low;
}

function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      title="Scroll to top"
      style={{
        position: "fixed",
        bottom: isMobile ? 18 : 26,
        right: isMobile ? 14 : 24,
        width: isMobile ? 42 : 48,
        height: isMobile ? 42 : 48,
        borderRadius: "50%",
        background: "var(--bg3)",
        color: "var(--amber)",
        border: "1px solid var(--border-strong)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 4px 16px rgba(0,0,0,.4)",
        zIndex: 8000,
        cursor: "pointer",
      }}
    >
      <ArrowUp size={isMobile ? 18 : 20} />
    </button>
  );
}

const TRACK_STAGE_LABELS = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Done",
  SKIPPED: "Not Needed",
};
const TRACK_STAGE_COLORS = {
  PENDING: "#888",
  IN_PROGRESS: "#f5a623",
  COMPLETED: "#22c55e",
  SKIPPED: "#555",
};

function TrackPage() {
  const [jobNo, setJobNo] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isMobile = useIsMobile();

  async function search(e) {
    e?.preventDefault();
    const q = jobNo.trim();
    if (!q) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await api.track(q);
      setResult(res);
    } catch (err) {
      setError(err.message || "Album not found.");
    } finally {
      setLoading(false);
    }
  }

  const completedCount =
    result?.stages?.filter(
      (s) => s.status === "COMPLETED" || s.status === "SKIPPED",
    ).length || 0;
  const totalStages = result?.stages?.length || 4;
  const progressPct = result
    ? Math.round((completedCount / totalStages) * 100)
    : 0;

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0a0a0a",
        color: "#f0f0f0",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: isMobile ? "32px 16px" : "60px 20px",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <img
        src={logo}
        alt="Logo"
        style={{ height: 64, borderRadius: 50, marginBottom: 16 }}
      />
      <div
        style={{
          fontSize: isMobile ? 20 : 24,
          fontWeight: 800,
          color: "#f5a623",
          marginBottom: 4,
          textAlign: "center",
        }}
      >
        Track Your Album
      </div>
      <div
        style={{
          fontSize: 13,
          color: "#999",
          marginBottom: 28,
          textAlign: "center",
        }}
      >
        Enter your Job No to see production status
      </div>

      <form
        onSubmit={search}
        style={{
          width: "100%",
          maxWidth: 420,
          display: "flex",
          gap: 8,
          marginBottom: 24,
        }}
      >
        <input
          value={jobNo}
          onChange={(e) => setJobNo(e.target.value)}
          placeholder="Ex. 0001"
          autoFocus
          style={{
            flex: 1,
            margin: 0,
            padding: "14px 16px",
            fontSize: 16,
            background: "#1a1a1a",
            border: "1px solid #333",
            borderRadius: 8,
            color: "#fff",
          }}
        />
        <button
          type="submit"
          disabled={loading || !jobNo.trim()}
          style={{
            padding: "14px 22px",
            background: loading ? "#333" : "#f5a623",
            color: loading ? "#888" : "#000",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
          }}
        >
          {loading ? "…" : "Search"}
        </button>
      </form>

      {error && (
        <div
          style={{
            width: "100%",
            maxWidth: 420,
            background: "#2a0000",
            border: "1px solid #6a2a00",
            color: "#ff9060",
            borderRadius: 8,
            padding: "14px 16px",
            fontSize: 14,
            textAlign: "center",
          }}
        >
          ⚠ {error}
        </div>
      )}

      {result && (
        <div
          style={{
            width: "100%",
            maxWidth: 420,
            background: "#1a1a1a",
            border: "1px solid #333",
            borderRadius: 12,
            padding: "20px 22px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: "#f5a623",
                fontFamily: "monospace",
              }}
            >
              {result.job_no}
            </div>
            {result.couple_name && (
              <div style={{ fontSize: 15, color: "#e0e0e0", marginTop: 2 }}>
                {result.couple_name}
              </div>
            )}
            <div style={{ fontSize: 12, color: "#999", marginTop: 6 }}>
              Expected Delivery:{" "}
              {new Date(result.dele_date).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </div>
          </div>

          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                color: "#999",
                marginBottom: 6,
              }}
            >
              <span>Progress</span>
              <span>{progressPct}%</span>
            </div>
            <div
              style={{
                width: "100%",
                height: 8,
                background: "#0a0a0a",
                borderRadius: 4,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: "100%",
                  background: result.is_fully_completed ? "#22c55e" : "#f5a623",
                  transition: "width .4s ease",
                }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {result.stages.map((s, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "#0a0a0a",
                  border: "1px solid #2a2a2a",
                  borderRadius: 6,
                  padding: "10px 14px",
                }}
              >
                <span
                  style={{ fontSize: 13, fontWeight: 700, color: "#e0e0e0" }}
                >
                  {s.label}
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    padding: "3px 10px",
                    borderRadius: 20,
                    background: TRACK_STAGE_COLORS[s.status] + "22",
                    color: TRACK_STAGE_COLORS[s.status],
                    border: `1px solid ${TRACK_STAGE_COLORS[s.status]}55`,
                  }}
                >
                  {TRACK_STAGE_LABELS[s.status] || s.status}
                </span>
              </div>
            ))}
          </div>

          {result.is_fully_completed && (
            <div
              style={{
                textAlign: "center",
                padding: "10px 0",
                background: "#001a00",
                border: "1px solid #1a4a1a",
                color: "#6aaa6a",
                borderRadius: 6,
                fontWeight: 800,
                fontSize: 13,
              }}
            >
              ✓ Your album is ready!
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 32, fontSize: 11, color: "#eeecec" }}>
        i Lab Gampaha
      </div>
    </div>
  );
}

// ── Shell ─────────────────────────────────────────────────────────────────────
function Shell({ title, accent = "var(--amber)", topRightPrimary, topRightMid, topRight, children }) {
  const IS_ADMIN = IS_PRIVILEGED; // supervisor gets the admin header (back button, history, etc.)
  const [, forceUpdate] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    const handler = () => forceUpdate((n) => n + 1);
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

  const path = window.location.pathname;
  const onDashboard = path === "/";
  const onHistory = path === "/history";
  const onDamages =
    path === "/damages" || /^\/station\/[\w]+\/damages$/.test(path);
  const onPapers = path === "/papers";
  const onEntry = path === "/entry";
  const onBox = path === "/boxmaker";
  const onManage = path === "/manage";
  const lowStock = useLowStockBlink();

  const onSubPage =
    onHistory || onDamages || onPapers || onEntry || onBox || onManage;
  const isAtOwnHome = !IS_ADMIN && path === getDeptHomePath();

  // Close the mobile menu whenever the route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  const menuItemStyle = {
    width: "100%",
    textAlign: "left",
    padding: "12px 14px",
    borderRadius: 8,
    fontWeight: 700,
    fontSize: 14,
    display: "flex",
    alignItems: "center",
    gap: 10,
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg0)",
      }}
    >
      <header
        style={{
          background: "var(--bg1)",
          borderBottom: "1px solid var(--border)",
          padding: isMobile ? "8px 10px" : "0 20px",
          minHeight: 60,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          rowGap: 8,
          gap: isMobile ? 8 : 14,
          position: "sticky",
          top: 0,
          zIndex: 100,
          boxShadow: "0 2px 16px rgba(0,0,0,.45)",
        }}
      >
        <div
          style={{
            width: 3,
            height: 36,
            background: accent,
            borderRadius: 2,
            flexShrink: 0,
          }}
        />
        <img
          src={logo}
          alt="Logo"
          style={{ height: isMobile ? 32 : 40, borderRadius: 50 }}
        />
        <span
          className="r-header-title"
          style={{
            fontFamily: "var(--fm)",
            fontWeight: 700,
            fontSize: isMobile ? 13 : 16,
            letterSpacing: ".04em",
            color: "var(--text-pri)",
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </span>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexShrink: 0,
            flexWrap: "wrap",
            justifyContent: "flex-end",
            width: isMobile ? "100%" : "auto",
            order: isMobile ? 3 : 0,
            position: "relative",
          }}
        >
          {isMobile ? (
            <>
              {/* Back button — always visible */}
              {IS_ADMIN && !onDashboard && (
                <button
                  onClick={() => navigate("/")}
                  style={{
                    padding: "6px 10px",
                    background: "var(--amber)",
                    color: "#000",
                    border: "none",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 11,
                  }}
                >
                  ← Dashboard
                </button>
              )}
              {!IS_ADMIN && onSubPage && !isAtOwnHome && (
                <button
                  onClick={() => navigate(getDeptHomePath())}
                  style={{
                    padding: "6px 10px",
                    background: "var(--amber)",
                    color: "#000",
                    border: "none",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 11,
                  }}
                >
                  ← {getDeptLabel()}
                </button>
              )}

              {/* Search — always visible */}
              <GlobalSearchBar />

              {/* Primary action stays visible */}
              {topRightPrimary}

              {/* Hamburger toggle */}
              <button
                onClick={() => setMenuOpen((o) => !o)}
                title="More options"
                style={{
                  padding: "8px 10px",
                  background: menuOpen ? "var(--amber)" : "var(--bg3)",
                  color: menuOpen ? "#000" : "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                {menuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>

              {/* Counts — always visible */}
              {topRight}

              {/* Backdrop + dropdown menu panel */}
              {menuOpen && (
                <>
                  <div
                    onClick={() => setMenuOpen(false)}
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 140,
                      background: "transparent",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: "calc(100% + 8px)",
                      right: 0,
                      width: "min(320px, 92vw)",
                      background: "var(--bg1)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      zIndex: 150,
                      padding: 10,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      boxShadow: "0 10px 40px rgba(0,0,0,.55)",
                      maxHeight: "70vh",
                      overflowY: "auto",
                    }}
                  >
                    {ROLE === "PRINTING" && !IS_ADMIN && (
                      <ThankYouCardButton isMobile forceLabel />
                    )}

                    {!IS_ADMIN && !onSubPage && DAMAGE_DEPTS.includes(ROLE) && (
                      <button
                        onClick={() => {
                          navigate(`/station/${ROLE.toLowerCase()}/damages`);
                          setMenuOpen(false);
                        }}
                        style={{
                          ...menuItemStyle,
                          background: "var(--danger-bg)",
                          color: "var(--red)",
                          border: "1px solid var(--red)",
                        }}
                      >
                        <TriangleAlert size={14} /> Report Damages
                      </button>
                    )}

                    {!IS_ADMIN && !onSubPage && ROLE === "PRINTING" && (
                      <button
                        onClick={() => {
                          navigate("/papers");
                          setMenuOpen(false);
                        }}
                        className={lowStock ? "blink" : ""}
                        style={{
                          ...menuItemStyle,
                          background: lowStock
                            ? "var(--danger-bg)"
                            : "var(--info-bg)",
                          color: lowStock ? "var(--red)" : "var(--blue)",
                          border: `1px solid ${lowStock ? "var(--red)" : "var(--blue)"}`,
                        }}
                      >
                        📄 {lowStock ? "Papers (Low Stock!)" : "Paper Stock"}
                      </button>
                    )}

                    {topRightMid &&
                      cloneElement(topRightMid, { forceLabel: true })}

                    {IS_ADMIN && !onHistory && (
                      <button
                        onClick={() => {
                          navigate("/history");
                          setMenuOpen(false);
                        }}
                        style={{
                          ...menuItemStyle,
                          background: "var(--bg3)",
                          color: "var(--text-sec)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <Calendar size={14} /> History
                      </button>
                    )}
                    {!IS_ADMIN && !onSubPage && (
                      <button
                        onClick={() => {
                          navigate("/history");
                          setMenuOpen(false);
                        }}
                        style={{
                          ...menuItemStyle,
                          background: "var(--bg3)",
                          color: "var(--text-pri)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <Calendar size={14} /> History
                      </button>
                    )}

                    <AppearanceButton isMobile forceLabel />

                    <button
                      onClick={() => {
                        downloadQR();
                        setMenuOpen(false);
                      }}
                      style={{
                        ...menuItemStyle,
                        background: "var(--bg3)",
                        color: "var(--cyan)",
                        border: "1px solid var(--cyan)",
                      }}
                    >
                      <Download size={14} /> Download Tracking QR
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              {/* ── Desktop layout (unchanged) ── */}
              {IS_ADMIN && !onDashboard && (
                <button
                  onClick={() => navigate("/")}
                  style={{
                    padding: "8px 14px",
                    background: "var(--amber)",
                    color: "#000",
                    border: "none",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  ← Dashboard
                </button>
              )}
              {!IS_ADMIN && onSubPage && !isAtOwnHome && (
                <button
                  onClick={() => navigate(getDeptHomePath())}
                  style={{
                    padding: "8px 14px",
                    background: "var(--amber)",
                    color: "#000",
                    border: "none",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  ← {getDeptLabel()}
                </button>
              )}

              <GlobalSearchBar />

              {topRightPrimary}

              {ROLE === "PRINTING" && !IS_ADMIN && (
                <ThankYouCardButton isMobile={isMobile} />
              )}

              {!IS_ADMIN && !onSubPage && DAMAGE_DEPTS.includes(ROLE) && (
                <button
                  onClick={() =>
                    navigate(`/station/${ROLE.toLowerCase()}/damages`)
                  }
                  style={{
                    padding: "8px 14px",
                    background: "var(--danger-bg)",
                    color: "var(--red)",
                    border: "1px solid var(--red)",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  ⚠ Damages
                </button>
              )}

              {!IS_ADMIN && !onSubPage && ROLE === "PRINTING" && (
                <button
                  onClick={() => navigate("/papers")}
                  className={lowStock ? "blink" : ""}
                  style={{
                    padding: "8px 14px",
                    background: lowStock
                      ? "var(--danger-bg)"
                      : "var(--info-bg)",
                    color: lowStock ? "var(--red)" : "var(--blue)",
                    border: `1px solid ${lowStock ? "var(--red)" : "var(--blue)"}`,
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  {lowStock ? "Papers (Low!)" : "Papers"}
                </button>
              )}

              {topRightMid}

              {IS_ADMIN && !onHistory && (
                <button
                  onClick={() => navigate("/history")}
                  style={{
                    padding: "8px 14px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  History
                </button>
              )}
              {!IS_ADMIN && !onSubPage && (
                <button
                  onClick={() => navigate("/history")}
                  style={{
                    padding: "8px 14px",
                    background: "var(--bg3)",
                    color: "var(--text-pri)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  History
                </button>
              )}

              <AppearanceButton isMobile={isMobile} />

              <button
                onClick={downloadQR}
                title="Download Album Tracking QR"
                style={{
                  padding: "8px 14px",
                  background: "var(--bg3)",
                  color: "var(--cyan)",
                  border: "1px solid var(--cyan)",
                  borderRadius: 6,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontSize: 13,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Download size={14} />
              </button>

              {topRight}
            </>
          )}
        </div>
      </header>
      <main
        className="r-main-pad"
        style={{
          flex: 1,
          padding: 20,
          maxWidth: 1400,
          width: "100%",
          margin: "0 auto",
          boxSizing: "border-box",
        }}
      >
        {children}
      </main>
      <footer
        style={{
          borderTop: "1px solid var(--border)",
          background: "var(--bg1)",
          padding: "10px 20px",
          textAlign: "center",
          fontSize: 11,
          color: "var(--text-dim)",
          letterSpacing: ".08em",
          fontFamily: "Inter, sans-serif",
          fontWeight: 600,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "3px 10px",
            borderRadius: 99,
            background: "var(--bg3)",
            border: "1px solid var(--border)",
            color: "var(--text-dim)",
            letterSpacing: ".04em",
          }}
        >
          v1.1
        </span>
        <span> 2026 </span>
        <span style={{ color: "var(--amber)", fontWeight: 700 }}>
          Yasith Wijesuriya
        </span>{" "}
        - All rights reserved
      </footer>
      <ScrollToTopButton />
    </div>
  );
}

// ── Sec ──────────────────────────────────────────────────────────────────
function Sec({ title, accent = "var(--amber)", children }) {
  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: 18,
      }}
    >
      <div
        style={{
          fontFamily: "var(--fd)",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          color: accent,
          marginBottom: 14,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div
          style={{ width: 2, height: 14, background: accent, borderRadius: 1 }}
        />
        {title}
      </div>
      {children}
    </div>
  );
}


function boxPouchLabel(status) {
  if (status === "COMPLETE") return "Complete";
  if (status === "NOT_NEEDED") return "Not Needed";
  return "Processing";
}
function boxPouchAccent(status) {
  if (status === "COMPLETE") return "#22c55e";
  if (status === "NOT_NEEDED") return "#888";
  return "#f59e0b";
}
function EntryCalendar({
  year,
  month,
  onYearMonth,
  dotDays,
  selectedDate,
  onSelect,
  accent = "var(--amber)",
  onAfterSelect,
}) {
  const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDay = new Date(year, month - 1, 1).getDay();
  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  function selectDay(d) {
    const mm = String(month).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    onSelect(`${year}-${mm}-${dd}`);
    onAfterSelect?.();
  }

  const selDay = selectedDate.startsWith(
    `${year}-${String(month).padStart(2, "0")}`,
  )
    ? parseInt(selectedDate.slice(8))
    : -1;

  return (
    <div style={{ background: "var(--bg3)", borderRadius: 8, padding: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <button
          onClick={() => {
            if (month === 1) onYearMonth(year - 1, 12);
            else onYearMonth(year, month - 1);
          }}
          style={{ color: "var(--text-sec)", fontSize: 16, padding: "0 6px" }}
        >
          ◀
        </button>
        <span
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: accent,
            fontFamily: "var(--fm)",
          }}
        >
          {monthNames[month - 1]} {year}
        </span>
        <button
          onClick={() => {
            if (month === 12) onYearMonth(year + 1, 1);
            else onYearMonth(year, month + 1);
          }}
          style={{ color: "var(--text-sec)", fontSize: 16, padding: "0 6px" }}
        >
          ▶
        </button>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7,1fr)",
          gap: 2,
          marginBottom: 4,
        }}
      >
        {DAYS.map((d) => (
          <div
            key={d}
            style={{
              textAlign: "center",
              fontSize: 9,
              color: "var(--text-dim)",
              fontWeight: 700,
              padding: "2px 0",
            }}
          >
            {d}
          </div>
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7,1fr)",
          gap: 2,
        }}
      >
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} />;
          const hasDot = !!dotDays[String(d)];
          const isActive = d === selDay;
          return (
            <button
              key={d}
              onClick={() => selectDay(d)}
              style={{
                position: "relative",
                padding: "6px 2px",
                borderRadius: 4,
                fontSize: 12,
                fontWeight: isActive ? 800 : 500,
                background: isActive ? accent : "transparent",
                color: isActive
                  ? "var(--bg0)"
                  : hasDot
                    ? "var(--text-pri)"
                    : "var(--text-sec)",
                border:
                  hasDot && !isActive
                    ? "1px solid var(--border)"
                    : "1px solid transparent",
                minHeight: 32,
              }}
            >
              {d}
              {hasDot && !isActive && (
                <span
                  style={{
                    position: "absolute",
                    bottom: 2,
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: 4,
                    height: 4,
                    borderRadius: "50%",
                    background: "var(--green)",
                    display: "block",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
      <button
        onClick={() => {
          const t = new Date();
          onYearMonth(t.getFullYear(), t.getMonth() + 1);
          onSelect(slDateStr(t));
          onAfterSelect?.();
        }}
        style={{
          marginTop: 8,
          width: "100%",
          padding: "6px 0",
          fontSize: 11,
          fontWeight: 700,
          color: accent,
          background: "var(--bg2)",
          borderRadius: 4,
          border: "1px solid var(--border)",
        }}
      >
        Today
      </button>
    </div>
  );
}

// ── Chip ──────────────────────────────────────────────────────────────────────
function Chip({ label, value, accent = "#555" }) {
  if (!value) return null;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0,
        fontSize: 12,
        borderRadius: 6,
        overflow: "hidden",
        border: `1px solid ${accent}33`,
        borderLeft: `3px solid ${accent}`,
        alignSelf: "flex-start",
      }}
    >
      <span
        style={{
          padding: "4px 7px",
          background: "var(--surface-sunken)",
          color: "var(--text-dim)",
          fontSize: 11,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: ".07em",
          borderRight: `1px solid ${accent}33`,
        }}
      >
        {label}
      </span>
      <span
        style={{
          padding: "4px 9px",
          background: "var(--surface-sunken)",
          color: "var(--text-pri)",
          fontWeight: 700,
          fontSize: 12,
        }}
      >
        {value}
      </span>
    </span>
  );
}

function AlbumTypeBadge({ type }) {
  if (!type) return null;
  if (type === "NORMAL") {
    return (
      <span
        style={{
          fontSize: 11,
          padding: "3px 9px",
          borderRadius: 4,
          fontWeight: 800,
          letterSpacing: ".06em",
          textTransform: "uppercase",
          background: "#0d3b2a",
          color: "#7fffb0",
          border: "1px solid #16a34a",
        }}
      >
        Magazine Album
      </span>
    );
  }
  const isStory = type === "STORY";
  return (
    <span
      style={{
        fontSize: 11,
        padding: "3px 9px",
        borderRadius: 4,
        fontWeight: 800,
        letterSpacing: ".06em",
        textTransform: "uppercase",
        background: isStory ? "#3b1d6b" : "#0d3b5c",
        color: isStory ? "#c9a6ff" : "#7fd4ff",
        border: `1px solid ${isStory ? "#7c3aed" : "#0ea5e9"}`,
      }}
    >
      {isStory ? "Story Album" : "Rebind Album"}
    </span>
  );
}

// ── Special note block ────────────────────────────────────────────────────────
function SpecialNote({ note }) {
  if (!note) return null;
  return (
    <div
      style={{
        background: "var(--warn-bg)",
        border: "1px solid var(--warn-border)",
        borderLeft: "4px solid var(--amber)",
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          background: "var(--warn-bg)",
          padding: "6px 12px",
          borderBottom: "1px solid var(--warn-border)",
          display: "flex",
          alignItems: "center",
          gap: 7,
        }}
      >
        <Speech size={14} />
        <span
          style={{
            fontSize: 13,
            color: "var(--text-pri)",
            textTransform: "uppercase",
            letterSpacing: ".12em",
            fontWeight: 800,
          }}
        >
          Special Instructions
        </span>
      </div>
      <div
        style={{
          padding: "10px 14px",
          fontSize: 12,
          color: "var(--text-pri)",
          lineHeight: 1.7,
          fontWeight: 700,
          textTransform: "uppercase",
        }}
      >
        {note}
      </div>
    </div>
  );
}

// ── Edit history (who changed what, and when) ─────────────────────────
function EditHistoryBlock({ logs }) {
  if (!logs || logs.length === 0) return null;
  return (
    <div
      style={{
        background: "var(--info-bg)",
        border: "1px solid var(--info-border)",
        borderLeft: "4px solid var(--cyan)",
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "6px 12px",
          borderBottom: "1px solid var(--info-border)",
          fontSize: 12,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: ".12em",
          color: "var(--text-pri)",
        }}
      >
        Edited After Entry ({logs.length})
      </div>
      <div style={{ padding: "8px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
        {[...logs].reverse().map((l) => (
          <div key={l.id} style={{ fontSize: 12, color: "var(--text-pri)" }}>
            <div style={{ fontWeight: 800 }}>
              👤 {l.edited_by}
              <span style={{ fontWeight: 600, color: "var(--text-dim)", marginLeft: 8 }}>
                {parseUTC(l.edited_at).toLocaleString("en-GB", {
                  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
                })}
              </span>
            </div>
            <ul style={{ margin: "3px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>
              {l.changes.map((c, i) => (
                <li key={i}>
                  <b>{c.label}:</b>{" "}
                  <span style={{ textDecoration: "line-through", color: "var(--red)" }}>
                    {c.old || "empty"}
                  </span>{" "}
                  → <span style={{ color: "var(--green)", fontWeight: 700 }}>{c.new || "empty"}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Operator tag ──────────────────────────────────────────────────────────────
function OperatorTag({ log, dept }) {
  if (!log?.operator_name && !log?.laminated_by) return null;
  const showUnder = dept === "PRINTING" && log.under_whom;
  const showMachine = dept === "PRINTING" && log.machine;
  const isLaminating = dept === "LAMINATING";
  const machineLabel =
    {
      GREEN_2: "Green 2",
      GREEN_3: "Green 3",
      EPSON: "Epson",
      GREEN_3_NEW: "Green IV",
    }[log.machine] || log.machine;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        flexWrap: "wrap",
        marginTop: 3,
      }}
    >
      {log.operator_name && (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 11,
            fontWeight: 700,
            padding: "2px 7px",
            borderRadius: 4,
            background: "var(--info-bg)",
            border: `1px solid ${isLaminating ? "#06b6d4" : "var(--border-strong)"}`,
            color: "var(--text-pri)",
            letterSpacing: ".08em",
          }}
        >
          {isLaminating ? (
            <span style={{ color: "var(--red)" }}>ACCU. BY </span>
          ) : (
            "👤"
          )}
          {log.operator_name}
        </span>
      )}
      {showUnder && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: "2px 7px",
            borderRadius: 4,
            background: "var(--info-bg)",
            border: "1px solid var(--border-strong)",
            color: "var(--text-pri)",
            letterSpacing: ".08em",
          }}
        >
          <span style={{ color: "var(--red)" }}>LOADED BY </span>{" "}
          {log.under_whom}
        </span>
      )}
      {showMachine && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "2px 7px",
            borderRadius: 4,
            background: "var(--info-bg)",
            border: "1px solid var(--border-strong)",
            color: "var(--text-pri)",
            letterSpacing: ".08em",
          }}
        >
          🖨 {machineLabel}
        </span>
      )}
      {isLaminating && log.laminated_by && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: "2px 7px",
            borderRadius: 4,
            background: "var(--info-bg)",
            border: "1px solid #0d3b5c",
            color: "var(--text-pri)",
            letterSpacing: ".08em",
          }}
        >
          <span style={{ color: "#0d3b5c" }}>LAMINATED BY </span>{" "}
          {log.laminated_by}
        </span>
      )}
    </div>
  );
}

// ── Stage row ─────────────────────────────────────────────────────────────────
function StageRow({ job }) {
  const delayed = job.logs?.some((l) => l.is_delayed && !l.exited_at);
  return (
    <div
      style={{
        background: "var(--bg1)",
        borderRadius: 6,
        overflow: "hidden",
        border: `1px solid ${delayed ? "var(--red)" : "var(--text-pri)"}`,
      }}
    >
      <div
        style={{
          padding: "6px 12px",
          borderBottom: "1px solid #ffffff",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: "var(--text-pri)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
            fontWeight: 800,
          }}
        >
          Production Pipeline
        </span>
        {delayed && (
          <span
            className="blink"
            style={{ fontSize: 11, color: "var(--red)", fontWeight: 700 }}
          >
            ⚠ DELAYED
          </span>
        )}
        {job.is_fully_completed && (
          <span
            style={{ fontSize: 11, color: "var(--green)", fontWeight: 700 }}
          >
            ✓ ALL DONE
          </span>
        )}
      </div>
      {/* 2-col on mobile, 4-col on desktop */}
      <div
        className="r-stage-row"
        style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)" }}
      >
        {STEPS.map((st, i) => {
          const sv = job[st.field];
          const completedLog = job.logs?.find(
            (l) => l.department === st.dept && l.exited_at,
          );
          const activeLog = job.logs?.find(
            (l) => l.department === st.dept && !l.exited_at,
          );
          const reason = activeLog?.delay_reason || completedLog?.delay_reason;
          const isDelayed = activeLog?.is_delayed || completedLog?.is_delayed;
          const log = activeLog || completedLog;
          let bg, textClr, icon, statusLabel, fontSize;
          if (sv === "COMPLETED") {
            bg = st.color + "30";
            textClr = "var(--text-pri)";
            statusLabel = "Done";
          } else if (sv === "IN_PROGRESS") {
            bg = "var(--process)";
            textClr = "var(--amber)";
            fontSize = "10px";
            statusLabel = "IN PROGRESS. . .";
          } else if (sv === "SKIPPED") {
            bg = "transparent";
            textClr = "var(--text-pri)";
            fontSize = "10px";
            statusLabel = "Skipped";
          } else {
            bg = "transparent";
            textClr = "var(--text-pri)";
            fontSize = "10px";
            statusLabel = "Pending";
          }
          return (
            <div
              key={st.label}
              style={{
                fontWeight: 700,
                letterSpacing: ".04em",
                padding: "10px 12px",
                background: bg,
                borderRight: i < 3 ? "1px solid var(--text-pri)" : "none",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                borderTop:
                  sv === "IN_PROGRESS"
                    ? `2px solid ${st.color}`
                    : "2px solid transparent",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span
                  style={{
                    fontSize: 14,
                    fontWeight: 800,
                    color: "var(--text-pri)",
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                  }}
                >
                  {icon} {st.label}
                </span>
                {sv === "COMPLETED" && (
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      color: "var(--text-pri)",
                      fontWeight: 900,
                    }}
                  >
                    DONE{" "}
                    <span>
                      <ArrowRight size={14} />
                    </span>
                  </span>
                )}
              </div>
              <span style={{ fontSize: 11, color: textClr, opacity: 0.75 }}>
                {statusLabel}
              </span>

              {sv === "IN_PROGRESS" && (
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--text-pri)",
                    fontWeight: 600,
                  }}
                >
                  RUNNING..
                </span>
              )}
              {reason && (
                <div
                  style={{
                    fontSize: 11,
                    color: isDelayed ? "var(--text-pri)" : "var(--text-dim)",
                    background: isDelayed
                      ? "rgba(255,100,0,.08)"
                      : "rgba(255,255,255,.03)",
                    borderRadius: 3,
                    padding: "3px 6px",
                    lineHeight: 1.4,
                    borderLeft: `2px solid ${isDelayed ? "#ff6030" : "var(--border)"}`,
                  }}
                >
                  {reason}
                </div>
              )}
              <OperatorTag log={activeLog || completedLog} dept={st.dept} />

              {log &&
                (log.entered_at || log.exited_at || log.duration_minutes) && (
                  <div
                    style={{
                      marginTop: 6,
                      background: "var(--bg0)",
                      border: "1px #ffffff solid",
                      borderRadius: 6,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        padding: "4px 8px",
                        background: "rgba(255,255,255,.04)",
                        borderBottom: "1px solid var(--border)",
                        fontSize: 11,
                        fontWeight: 700,
                        letterSpacing: ".11em",
                        textTransform: "uppercase",
                        color: "var(--red)",
                      }}
                    >
                      Time Log
                    </div>

                    <div
                      style={{
                        padding: "6px 8px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      {log.entered_at && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 4,
                          }}
                        >
                          <span
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              fontSize: 11,
                              color: "var(--text-sec)",
                            }}
                          >
                            Start
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: "var(--text-pri)",
                            }}
                          >
                            {fmtSLDateTime(log.entered_at)}
                          </span>
                        </div>
                      )}

                      {log.exited_at && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap", 
                            gap: 4,
                          }}
                        >
                          <span
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              fontSize: 11,
                              color: "var(--text-sec)",
                            }}
                          >
                            End
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: "var(--text-pri)",
                            }}
                          >
                            {fmtSLDateTime(log.exited_at)}
                          </span>
                        </div>
                      )}

                      {log.duration_minutes && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginTop: 2,
                            paddingTop: 4,
                            borderTop: "1px dashed var(--border)",
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              color: "var(--green)",
                              fontWeight: 700,
                            }}
                          >
                            Duration
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              color: log.is_delayed
                                ? "var(--red)"
                                : "var(--green)",
                              letterSpacing: ".04em",
                              textTransform: "uppercase",
                            }}
                          >
                            {log.duration_minutes} min
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Delay reasons summary list ────────────────────────────────────────────────
function DelayReasonsList({ logs }) {
  const delayed = logs?.filter((l) => l.is_delayed && l.delay_reason);
  if (!delayed || delayed.length === 0) return null;
  const deptLabel = {
    PRINTING: "Printing",
    LAMINATING: "Laminating",
    LASER_CUTTING: "Laser Cutting",
    BINDING: "Binding",
  };
  const deptColor = {
    PRINTING: "#3b82f6",
    LAMINATING: "#06b6d4",
    LASER_CUTTING: "#a855f7",
    BINDING: "#22c55e",
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Section title */}
      <div
        style={{
          fontSize: 11,
          color: "var(--text-pri)",
          textTransform: "uppercase",
          letterSpacing: ".16em",
          fontWeight: 700,
          paddingLeft: 2,
        }}
      >
        Delay Log
      </div>

      {delayed.map((l) => (
        <div
          key={l.id}
          style={{
            background:
              "linear-gradient(180deg, #353538 0%, var(--surface-sunken) 100%)",
            borderRadius: 10,
            padding: "12px 12px",
            border: "1px solid #ffffff",
            boxShadow: "0 1px 2px rgba(0,0,0,0.35)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {/* TOP ROW */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: ".1em",
                textTransform: "uppercase",
                color: deptColor[l.department] || "#EF4444",
              }}
            >
              {deptLabel[l.department] || l.department}
            </span>

            {l.duration_minutes && (
              <span
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  color: "var(--text-dim)",
                  fontWeight: 500,
                  background: "var(--surface-sunken)",
                  padding: "3px 8px",
                  borderRadius: 999,
                  border: "1px solid var(--border-strong)",
                }}
              >
                <Timer size={12} />
                {l.duration_minutes}m
              </span>
            )}
          </div>

          {/* REASON */}
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <span
              style={{
                color: "var(--text-pri)",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                textTransform: "uppercase",
              }}
            >
              {l.delay_reason}

              {l.delay_reason_at && (
                <span
                  style={{
                    fontSize: 9,
                    color: "var(--text-pri)",
                    marginTop: "5px",
                    fontWeight: 600,
                  }}
                >
                  {parseUTC(l.delay_reason_at).toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </span>
          </div>

          {/* BOTTOM META */}
          {l.operator_name && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                marginTop: 2,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "var(--surface-sunken)",
                  border: "1px solid var(--border-strong)",
                  color: "var(--text-sec)",
                }}
              >
                👤 {l.operator_name}
              </span>

              {l.under_whom && l.department === "PRINTING" && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 500,
                    padding: "4px 10px",
                    borderRadius: 999,
                    background: "var(--surface-sunken)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-sec)",
                  }}
                >
                  <span style={{ color: "var(--red)" }}>LOADED BY</span>{" "}
                  {l.under_whom}
                </span>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function CompactCard({ job }) {
  const delayed = job.logs?.some((l) => l.is_delayed && !l.exited_at);
  const days = Math.ceil((new Date(job.dele_date) - new Date()) / 86400000);
  return (
    <div
      style={{
        background: "var(--bg2)",
        border: `1px solid ${delayed ? "var(--red)" : job.priority === "URGENT" ? "#5a1a1a" : "var(--border)"}`,
        borderRadius: 8,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 15,
              color: "var(--amber)",
              fontWeight: 800,
              letterSpacing: ".04em",
            }}
          >
            {job.job_no}
          </span>
          <span
            style={{ fontSize: 14, color: "var(--text-pri)", fontWeight: 600 }}
          >
            {job.customer}
          </span>
          {job.couple_name && (
            <span style={{ fontSize: 12, color: "var(--text-sec)" }}>
              / {job.couple_name}
            </span>
          )}
          {job.priority === "URGENT" && (
            <span
              style={{
                fontSize: 11,
                padding: "2px 7px",
                borderRadius: 4,
                background: "var(--red)",
                color: "#000",
                fontWeight: 800,
              }}
            >
              URGENT
            </span>
          )}
          <AlbumTypeBadge type={job.album_type} />
          {delayed && (
            <span
              className="blink"
              style={{
                fontSize: 11,
                padding: "2px 7px",
                borderRadius: 4,
                background: "var(--danger-bg)",
                color: "var(--red)",
                fontWeight: 800,
                border: "1px solid var(--red)",
              }}
            >
              LATE
            </span>
          )}
        </div>
        <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
          <div
            style={{
              fontSize: 13,
              fontFamily: "var(--fm)",
              fontWeight: 700,
              color:
                days < 2
                  ? "var(--red)"
                  : days < 5
                    ? "var(--amber)"
                    : "var(--text-sec)",
            }}
          >
            {new Date(job.dele_date).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
            })}
          </div>
          <div
            style={{
              fontSize: 11,
              color: days < 2 ? "var(--red)" : "var(--text-dim)",
            }}
          >
            {days < 0
              ? `${Math.abs(days)}d overdue`
              : days === 0
                ? "Today!"
                : days === 1
                  ? "Tomorrow"
                  : `${days}d left`}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
        <Chip label="Size" value={job.print_size} accent="#3b82f6" />
        <Chip label="Pages" value={job.print_pages} accent="#3b82f6" />
        <Chip label="Lam" value={job.laminate_type} accent="#06b6d4" />
        <Chip label="Laser" value={job.laser_cover_type} accent="#a855f7" />
        <Chip label="Rexing" value={job.bind_rexing_no} accent="#22c55e" />
        <Chip label="Box" value={job.box_type} accent="#f59e0b" />
        <Chip label="Deliver" value={job.delivery_type} accent="#888" />
        {job.payment_by && (
          <Chip label="Payment" value={job.payment_by} accent="#16a34a" />
        )}
        {job.box_pouch_status && (
          <Chip
            label="Box/Pouch"
            value={
              job.box_pouch_status === "COMPLETE" ? "Complete" : "Processing"
            }
            accent={job.box_pouch_status === "COMPLETE" ? "#22c55e" : "#f59e0b"}
          />
        )}
      </div>
      <SpecialNote note={job.special_note} />
      <StageRow job={job} />
    </div>
  );
}

// ── LivePanel ─────────────────────────────────────────────────────────────────
function LivePanel() {
  const [jobs, setJobs] = useState([]);
  const [open, setOpen] = useState(false);
  const load = () =>
    api
      .jobs()
      .then(setIfChanged(setJobs))
      .catch(() => {});

  useEffect(() => {
    load();
  }, []); // one fetch so the header count shows
  usePolling(load, POLL_INTERVAL_MS, open); // keep polling only while expanded
  const active = jobs.filter((j) => !j.is_fully_completed);
  return (
    <div style={{ marginTop: 28 }}>
      <button
        onClick={() => setOpen((p) => !p)}
        style={{
          background: "var(--bg0)",
          color: "var(--text-pri)",
          border: "1px solid var(--amber)",
          borderRadius: 8,
          padding: "7px 14px",
          fontSize: 14,
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 8,
          letterSpacing: ".04em",
        }}
      >
        <span className="blink" style={{ color: "var(--green)", fontSize: 11 }}>
          ●
        </span>
        LIVE FACTORY PIPELINE <ArrowRight size={14} fontWeight={700} />{" "}
        {active.length} ACTIVE JOB{active.length !== 1 ? "s" : ""}
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div
          className="si"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            maxHeight: 560,
            overflowY: "auto",
            padding: 2,
          }}
        >
          {active.length === 0 ? (
            <div
              style={{
                color: "var(--text-dim)",
                fontSize: 13,
                padding: "10px 0",
              }}
            >
              No active jobs.
            </div>
          ) : (
            active.map((j) => <CompactCard key={j.id} job={j} />)
          )}
        </div>
      )}
    </div>
  );
}

// ── Album Return tracking ─────────────────────────────────────────────
const RETURN_DEPT_LABELS = {
  PRINTING: "Printing",
  LASER_CUTTING: "Laser Cutting",
  LAMINATING: "Laminating",
  BINDING: "Binding",
};
const RETURN_DEPT_RANK = {
  PRINTING: 1,
  LASER_CUTTING: 2,
  LAMINATING: 3,
  BINDING: 4,
};
const RETURN_NAME_KEY = `ilab-return-name:${ROLE}`;

function getSavedReturnName() {
  try {
    return localStorage.getItem(RETURN_NAME_KEY) || "";
  } catch {
    return "";
  }
}
function saveReturnName(n) {
  try {
    localStorage.setItem(RETURN_NAME_KEY, n);
  } catch {}
}

function returnAgeMins(iso) {
  return Math.max(0, Math.floor((Date.now() - parseUTC(iso).getTime()) / 60000));
}
function returnAgeText(iso) {
  const mins = returnAgeMins(iso);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ${mins % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function returnLocationText(m) {
  if (!m) return null;
  const from = RETURN_DEPT_LABELS[m.from_department] || m.from_department;
  const to = RETURN_DEPT_LABELS[m.to_department] || m.to_department;
  if (m.status === "IN_TRANSIT")
    return m.kind === "FORWARD"
      ? `In transit: ${from} → ${to} (fixed)`
      : `In transit: ${from} → ${to} (returned)`;
  return `At ${to} (returned from ${from})`;
}

function LocationChip({ movement }) {
  if (!movement) return null;
  const transit = movement.status === "IN_TRANSIT";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Chip
        label="Location"
        value={returnLocationText(movement)}
        accent={transit ? "#f59e0b" : "#e53e3e"}
      />
      {movement.reason && (
        <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
          Reason: {movement.reason} · sent by {movement.sent_by}
        </div>
      )}
    </div>
  );
}

// ── Modal: send an album back ─────────────────────────────────────────
function ReturnAlbumModal({ job, fromDept, onClose, onDone, addToast }) {
  const isMobile = useIsMobile();
  const destinations = ["PRINTING", "LASER_CUTTING", "LAMINATING"].filter(
    (d) =>
      RETURN_DEPT_RANK[d] < RETURN_DEPT_RANK[fromDept] &&
      !(d === "LASER_CUTTING" && job.status_laser_cutting === "SKIPPED"),
  );
  const [to, setTo] = useState(destinations[0] || "");
  const [presets, setPresets] = useState([]);
  const [preset, setPreset] = useState("");
  const [custom, setCustom] = useState("");
  const [name, setName] = useState(getSavedReturnName);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .returnReasons()
      .then((d) => setPresets(d.reasons || []))
      .catch(() => {});
  }, []);

  const reason = [preset && preset !== "Other" ? preset : "", custom.trim()]
    .filter(Boolean)
    .join(" - ");
  const canSend = to && reason && name.trim() && !saving;

  async function send() {
    if (!canSend) return;
    setSaving(true);
    try {
      await api.sendReturn({
        job_id: job.id,
        from_department: fromDept,
        to_department: to,
        reason,
        sent_by: name.trim(),
      });
      saveReturnName(name.trim());
      addToast?.(
        `↩ #${job.job_no} sent back to ${RETURN_DEPT_LABELS[to]}.`,
        "success",
      );
      onDone?.();
      onClose();
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9400,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--red)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 22,
          width: "100%",
          maxWidth: 440,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--red)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 4,
            }}
          >
            ↩ Return Album from {RETURN_DEPT_LABELS[fromDept]}
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {job.customer}
          </div>
        </div>

        {destinations.length === 0 ? (
          <div style={{ color: "var(--red)", fontSize: 13 }}>
            There is no earlier department this album can be returned to.
          </div>
        ) : (
          <>
            <div>
              <label>Return to *</label>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {destinations.map((d) => (
                  <option key={d} value={d}>
                    {RETURN_DEPT_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label>Reason *</label>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  marginTop: 6,
                }}
              >
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset(preset === p ? "" : p)}
                    style={{
                      padding: "5px 12px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 4,
                      background: preset === p ? "var(--amber)" : "var(--bg3)",
                      color: preset === p ? "#000" : "var(--text-sec)",
                      border: `1px solid ${preset === p ? "var(--amber)" : "var(--border)"}`,
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <textarea
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="Extra details (required if you pick 'Other')…"
                rows={2}
              />
            </div>

            <div>
              <label>Your name *</label>
              <input
                value={name}
                onChange={(e) =>
                  setName(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()))
                }
                placeholder="Enter your name"
              />
            </div>
          </>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={send}
            disabled={!canSend || destinations.length === 0}
            style={{
              flex: 1,
              padding: "12px 0",
              background: canSend ? "var(--red)" : "var(--bg3)",
              color: canSend ? "#fff" : "var(--text-dim)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving ? "Sending…" : "↩ Send Back"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: receive / resolve a returned album ─────────────────────────
function ReturnActionModal({ movement, mode, onClose, onDone, addToast }) {
  const isMobile = useIsMobile();
  const [name, setName] = useState(getSavedReturnName);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const isReceive = mode === "receive";
  const fromLabel = RETURN_DEPT_LABELS[movement.from_department];
  const toLabel = RETURN_DEPT_LABELS[movement.to_department];

  async function submit() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (isReceive) {
        await api.receiveReturn(movement.id, name.trim());
        addToast?.(`✓ #${movement.job_no} received.`, "success");
      } else {
        await api.resolveReturn(movement.id, name.trim(), note.trim());
        addToast?.(
          `✔ #${movement.job_no} sent back to ${fromLabel}.`,
          "success",
        );
      }
      saveReturnName(name.trim());
      onDone?.();
      onClose();
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9400,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--amber)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 22,
          width: "100%",
          maxWidth: 420,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 4,
            }}
          >
            {isReceive
              ? "Confirm album arrived"
              : `Fixed - send back to ${fromLabel}`}
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}>
            {movement.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {movement.customer}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6 }}>
            {fromLabel} → {toLabel}
            {movement.reason ? ` · ${movement.reason}` : ""}
          </div>
        </div>

        <div>
          <label>Your name *</label>
          <input
            value={name}
            onChange={(e) =>
              setName(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()))
            }
            placeholder="Enter your name"
            autoFocus
          />
        </div>

        {!isReceive && (
          <div>
            <label>What was fixed? (optional)</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Reprinted pages 12-14"
              rows={2}
            />
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={submit}
            disabled={saving || !name.trim()}
            style={{
              flex: 1,
              padding: "12px 0",
              background: name.trim() ? "var(--amber)" : "var(--bg3)",
              color: name.trim() ? "#000" : "var(--text-dim)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving
              ? "Saving…"
              : isReceive
                ? "✓ Yes, I Received It"
                : "✔ Send Back"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Station panel: albums returned TO this department ─────────────────
function ReturnedToMePanel({ dept, addToast }) {
  const [rows, setRows] = useState([]);
  const [action, setAction] = useState(null); // { movement, mode }
  const [viewJob, setViewJob] = useState(null);

  const load = useCallback(() => {
    api
      .openReturns(dept)
      .then(setIfChanged(setRows))
      .catch(() => {});
  }, [dept]);

  usePolling(load, POLL_INTERVAL_MS, true, dept);

  function openJob(m) {
    api
      .getJob(m.job_id)
      .then(setViewJob)
      .catch(() => {});
  }

  if (rows.length === 0 && !action) return null;

  return (
    <div
      style={{
        background: "var(--card-bg)",
        border: "1px solid var(--red)",
        borderLeft: "4px solid var(--red)",
        borderRadius: 10,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div
        style={{
          fontFamily: "var(--fd)",
          fontSize: 13,
          fontWeight: 900,
          letterSpacing: ".1em",
          textTransform: "uppercase",
          color: "var(--red)",
        }}
      >
        ↩ Returned to {RETURN_DEPT_LABELS[dept] || "me"} ({rows.length})
      </div>

      {rows.map((m) => {
        const transit = m.status === "IN_TRANSIT";
        return (
          <div
            key={m.id}
            style={{
              background: "var(--bg2)",
              border: `1px solid ${transit ? "var(--amber)" : "var(--border)"}`,
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <button
                  onClick={() => openJob(m)}
                  style={{
                    fontFamily: "var(--fm)",
                    fontSize: 15,
                    fontWeight: 800,
                    color: "var(--amber)",
                    textDecoration: "underline",
                    padding: 0,
                    minHeight: "unset",
                  }}
                >
                  {m.job_no}
                </button>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: "var(--text-pri)",
                  }}
                >
                  {m.customer}
                  {m.couple_name ? ` / ${m.couple_name}` : ""}
                </div>
              </div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: "3px 9px",
                  borderRadius: 20,
                  background: transit ? "#f59e0b22" : "#22c55e22",
                  color: transit ? "#f59e0b" : "#22c55e",
                  border: `1px solid ${transit ? "#f59e0b55" : "#22c55e55"}`,
                }}
              >
                {transit ? "IN TRANSIT" : "AT MY DESK"}
              </span>
            </div>

            <div style={{ fontSize: 12, color: "var(--text-sec)" }}>
              {m.kind === "FORWARD" ? "Fixed and sent back by" : "Returned by"}{" "}
              <b>{RETURN_DEPT_LABELS[m.from_department]}</b> ({m.sent_by}) ·{" "}
              {returnAgeText(m.sent_at)} ago
            </div>
            {m.reason && (
              <div style={{ fontSize: 12, color: "var(--text-pri)" }}>
                Reason: {m.reason}
              </div>
            )}

            {transit ? (
              <button
                onClick={() => setAction({ movement: m, mode: "receive" })}
                style={{
                  padding: "9px 0",
                  background: "var(--amber)",
                  color: "#000",
                  borderRadius: 6,
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                ✓ Receive Album
              </button>
            ) : (
              <button
                onClick={() => setAction({ movement: m, mode: "resolve" })}
                style={{
                  padding: "9px 0",
                  background: "#16a34a",
                  color: "#fff",
                  borderRadius: 6,
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                ✔ Fixed - Send Back to {RETURN_DEPT_LABELS[m.from_department]}
              </button>
            )}
          </div>
        );
      })}

      {action && (
        <ReturnActionModal
          movement={action.movement}
          mode={action.mode}
          onClose={() => setAction(null)}
          onDone={load}
          addToast={addToast}
        />
      )}
      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
    </div>
  );
}

// ── Admin dashboard panel: every open return ──────────────────────────
function ReturnedAlbumsPanel() {
  const [rows, setRows] = useState(null);
  const [viewJob, setViewJob] = useState(null);

  usePolling(() =>
    api.openReturns().then(setIfChanged(setRows)).catch(() => {}),
  );

  if (!rows)
    return (
      <div
        style={{ textAlign: "center", padding: "16px 0", color: "var(--text-dim)" }}
      >
        LOADING…
      </div>
    );

  if (rows.length === 0)
    return (
      <div
        style={{ textAlign: "center", padding: "16px 0", color: "var(--text-dim)", fontSize: 13 }}
      >
        ✓ No albums are currently returned.
      </div>
    );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {rows.map((m) => {
        const stuck = returnAgeMins(m.sent_at) > 120; // 2 hours
        return (
          <div
            key={m.id}
            style={{
              background: "var(--bg2)",
              border: `1px solid ${stuck ? "var(--red)" : "var(--border)"}`,
              borderLeft: `4px solid ${stuck ? "var(--red)" : "#f59e0b"}`,
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <button
                onClick={() =>
                  api
                    .getJob(m.job_id)
                    .then(setViewJob)
                    .catch(() => {})
                }
                style={{
                  fontFamily: "var(--fm)",
                  fontSize: 14,
                  fontWeight: 800,
                  color: "var(--amber)",
                  textDecoration: "underline",
                  padding: 0,
                  minHeight: "unset",
                }}
              >
                {m.job_no}{" "}
                <span style={{ color: "var(--text-pri)", textDecoration: "none" }}>
                  {m.customer}
                </span>
              </button>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: stuck ? "var(--red)" : "var(--text-dim)",
                }}
              >
                {returnAgeText(m.sent_at)} {stuck ? "⚠" : ""}
              </span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-pri)" }}>
               {returnLocationText(m)}
            </div>
            {m.reason && (
              <div style={{ fontSize: 12, color: "var(--text-sec)" }}>
                Reason: {m.reason} · sent by {m.sent_by}
              </div>
            )}
          </div>
        );
      })}
      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={() => {}}
        />
      )}
    </div>
  );
}

// ── Job Dates: actual entry / per-department / completed dates ────────
function JobDatesPanel({ job }) {
  const latestLog = (dept) =>
    (job.logs || [])
      .filter((l) => l.department === dept)
      .sort((a, b) => parseUTC(b.entered_at) - parseUTC(a.entered_at))[0];

  function stageItem(label, dept, field, color) {
    const status = job[field];
    const log = latestLog(dept);
    if (status === "SKIPPED")
      return { label, color: "#666", main: "Not needed", sub: "" };
    if (status === "COMPLETED" && log?.exited_at)
      return {
        label, color,
        main: fmtSLDate(log.exited_at),
        sub: `Done ${fmtSLTime(log.exited_at)}` +
             (log.entered_at ? ` · Started ${fmtSLDate(log.entered_at)} ${fmtSLTime(log.entered_at)}` : ""),
      };
    if (status === "IN_PROGRESS" && log)
      return {
        label, color: "var(--amber)",
        main: "In progress",
        sub: `Started ${fmtSLDate(log.entered_at)} · ${fmtSLTime(log.entered_at)}`,
      };
    return { label, color: "var(--text-dim)", main: "Pending", sub: "" };
  }

  const items = [
    {
      label: "Entered", color: "var(--amber)",
      main: fmtSLDate(job.created_at),
      sub: fmtSLTime(job.created_at),
    },
    stageItem("Printing", "PRINTING", "status_printing", "var(--blue)"),
    stageItem("Laser Cut", "LASER_CUTTING", "status_laser_cutting", "var(--purple)"),
    stageItem("Laminating", "LAMINATING", "status_laminating", "var(--cyan)"),
    stageItem("Binding", "BINDING", "status_binding", "var(--green)"),
    job.is_fully_completed && job.completed_at
      ? {
          label: "Completed", color: "var(--green)",
          main: fmtSLDate(job.completed_at),
          sub: fmtSLTime(job.completed_at),
        }
      : { label: "Completed", color: "var(--text-dim)", main: "Not yet", sub: "" },
  ];

  return (
    <div
      style={{
        background: "var(--bg1)",
        border: "1px solid var(--border)",
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "6px 12px",
          borderBottom: "1px solid var(--border)",
          fontSize: 12,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: ".1em",
          color: "var(--text-pri)",
        }}
      >
        Job Dates
      </div>
      {/* auto-fit = 3 cols desktop, 2 cols tablet, 1-2 cols phone, no media query needed */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 8,
          padding: 10,
        }}
      >
        {items.map((it) => (
          <div
            key={it.label}
            style={{
              background: "var(--surface-sunken)",
              border: "1px solid var(--border)",
              borderLeft: `3px solid ${it.color}`,
              borderRadius: 6,
              padding: "7px 10px",
              minWidth: 0,
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".08em",
                color: it.color,
              }}
            >
              {it.label}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 800,
                color: "var(--text-pri)",
                marginTop: 2,
                wordBreak: "break-word",
              }}
            >
              {it.main}
            </div>
            {it.sub && (
              <div
                style={{
                  fontSize: 10,
                  color: "var(--text-dim)",
                  marginTop: 1,
                  lineHeight: 1.4,
                  wordBreak: "break-word",
                }}
              >
                {it.sub}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Full Job Card ─────────────────────────────────────────────────────────────
function JobCardFull({
  job,
  actionLabel,
  onAction,
  acting,
  actionBlocked = false,
  showExpiry = false,
  onAddReason,
  reasonDept,
  onReturn,
  returnDept,
  addToast = () => {},
}) {
  const isMobile = useIsMobile();
  const delayed = job.logs?.some((l) => l.is_delayed && !l.exited_at);
  const days = Math.ceil((new Date(job.dele_date) - new Date()) / 86400000);
  return (
    <div
      className={delayed ? "delayed-card" : ""}
      style={{
        background: "var(--card-bg)",
        border: `4px solid ${delayed ? "var(--red)" : job.priority === "URGENT" ? "var(--red)" : "none"}`,
        borderRadius: "12px 12px 0 0",
        boxShadow: delayed ? "0 0 0 1px var(--red)" : "none",
      }}
    >
      <div
        style={{
          background:
            job.priority === "URGENT"
              ? "var(--red)"
              : delayed
                ? "var(--red)"
                : "var(--border)",
        }}
      />
      <div
        style={{
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {/* Job header: title + delivery box - stacks on mobile */}
        <div
          className="r-job-header"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--fm)",
                  fontSize: 22,
                  color: "var(--amber)",
                  fontWeight: 800,
                  letterSpacing: ".04em",
                }}
              >
                {job.job_no}
              </span>
              {job.priority === "URGENT" && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "3px 9px",
                    borderRadius: 4,
                    background: "var(--red)",
                    color: "#000",
                    fontWeight: 800,
                    letterSpacing: ".06em",
                  }}
                >
                  <Flame size={18} color={"#ffa600"} /> URGENT
                </span>
              )}
              <AlbumTypeBadge type={job.album_type} />

              {/* ── NEW: EDITED badge ── */}
              {job.edit_logs?.length > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "3px 9px",
                    borderRadius: 4,
                    fontWeight: 800,
                    background: "var(--info-bg)",
                    color: "var(--cyan)",
                    border: "1px solid var(--cyan)",
                  }}
                >
                  EDITED
                </span>
              )}

              {delayed && (
                <span
                  className="blink"
                  style={{
                    fontSize: 11,
                    padding: "3px 9px",
                    borderRadius: 4,
                    background: "var(--danger-bg)",
                    color: "var(--red)",
                    fontWeight: 800,
                    border: "1px solid var(--red)",
                  }}
                >
                  ⏱ DELAYED
                </span>
              )}
              {showExpiry && job.completed_at && (
                <ExpiryBadge completedAt={job.completed_at} />
              )}
            </div>
            <div
              style={{
                fontSize: isMobile ? 17 : 16,
                fontWeight: 700,
                color: "var(--text-pri)",
                lineHeight: 1.3,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {job.customer}
            </div>
            {job.couple_name && (
              <div
                style={{ fontSize: 13, color: "var(--text-sec)", marginTop: 2 }}
              >
                {job.couple_name}
              </div>
            )}
            {job.order_no && (
              <div
                style={{ fontSize: 11, color: "var(--text-pri)", marginTop: 2 }}
              >
                Order: {job.order_no}
              </div>
            )}
          </div>
          {/* Delivery date box */}
          <div
            className="r-job-date-box"
            style={{
              textAlign: "center",
              flexShrink: 0,
              background:
                days < 2
                  ? "var(--danger-bg)"
                  : days < 5
                    ? "#1a1200"
                    : "var(--bg3)",
              border: `1px solid ${days < 2 ? "var(--red)" : days < 5 ? "var(--amber)" : "var(--border)"}`,
              borderRadius: 8,
              padding: "10px 14px",
              minWidth: 80,
            }}
          >
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".08em",
                marginBottom: 4,
              }}
            >
              Delivery
            </div>
            <div
              style={{
                fontFamily: "var(--fm)",
                fontSize: 16,
                fontWeight: 800,
                color:
                  days < 2
                    ? "var(--red)"
                    : days < 5
                      ? "var(--amber)"
                      : "var(--text-pri)",
              }}
            >
              {new Date(job.dele_date).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
              })}
            </div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color:
                  days < 2
                    ? "var(--red)"
                    : days < 5
                      ? "var(--amber)"
                      : "var(--text-dim)",
                marginTop: 2,
              }}
            >
              {days < 0
                ? `${Math.abs(days)}d overdue`
                : days === 0
                  ? "Today!"
                  : days === 1
                    ? "Tomorrow"
                    : `${days}d`}
            </div>
          </div>
        </div>
        <div style={{ height: 1, background: "var(--border)" }} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <Chip label="Print Size" value={job.print_size} accent="#3b82f6" />
          <Chip label="Pages" value={job.print_pages} accent="#3b82f6" />
          <Chip label="Laminate" value={job.laminate_type} accent="#06b6d4" />
          <Chip
            label="Laser Cover"
            value={job.laser_cover_type}
            accent="#a855f7"
          />
          <Chip label="Rexing" value={job.bind_rexing_no} accent="#22c55e" />
          <Chip label="Box Type" value={job.box_type} accent="#f59e0b" />
          <Chip label="Delivery" value={job.delivery_type} accent="#910e5f" />
        </div>
        <PaymentField job={job} addToast={addToast} />
        <BoxPouchField job={job} addToast={addToast} />
        <LocationChip movement={job.open_return} />
        <SpecialNote note={job.special_note} />
        <EditHistoryBlock logs={job.edit_logs} />
        <JobDatesPanel job={job} /> 
        <StageRow job={job} />
        <DelayReasonsList logs={job.logs} />
        {actionLabel &&
          onAction &&
          !job.open_return &&
          (() => {
            const isDone =
              actionLabel.toLowerCase().includes("done") ||
              actionLabel.toLowerCase().includes("complete") ||
              actionLabel.toLowerCase().includes("bound");
            // blocked = delay reason missing, shown in red-orange
            const bg = acting
              ? "var(--bg3)"
              : actionBlocked
                ? "#e58787"
                : isDone
                  ? "#16a34a"
                  : "var(--amber)";
            const clr = acting
              ? "var(--text-dim)"
              : actionBlocked
                ? "var(--text-pri)"
                : "#000";
            const border = actionBlocked ? "1px solid #a3a3a3" : "none";
            const shadow = actionBlocked
              ? "0 2px 12px rgba(229,62,62,.25)"
              : isDone
                ? "0 2px 12px rgba(22,163,74,.35)"
                : "0 2px 12px rgba(245,166,35,.22)";
            return (
              <button
                onClick={() => onAction(job)}
                disabled={acting}
                style={{
                  padding: "13px 20px",
                  background: bg,
                  color: clr,
                  border,
                  borderRadius: 8,
                  fontSize: 16,
                  fontWeight: 800,
                  letterSpacing: ".08em",
                  boxShadow: shadow,
                  width: "100%",
                }}
              >
                {acting ? "Working..." : actionLabel}
              </button>
            );
          })()}
        {onReturn &&
          returnDept &&
          !job.open_return &&
          !job.is_fully_completed &&
          job.status_printing === "COMPLETED" && (
            <button
              onClick={() => onReturn(job)}
              style={{
                padding: "9px 16px",
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 800,
                background: "var(--danger-bg)",
                color: "var(--red)",
                border: "1px solid var(--red)",
                letterSpacing: ".05em",
              }}
            >
              ↩ RETURN ALBUM TO EARLIER DEPARTMENT
            </button>
          )}
        {onAddReason &&
          (() => {
            const thisLog = job.logs?.find(
              (l) =>
                l.department === reasonDept && !l.exited_at && l.is_delayed,
            );
            if (!thisLog) return null;
            return (
              <button
                onClick={() => onAddReason(job)}
                style={{
                  padding: "9px 16px",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 900,
                  background: thisLog.delay_reason
                    ? "var(--surface-sunken)"
                    : "#035702",
                  color: "var(--text-pri)",
                  border: "1px solid #00ff3c",
                  letterSpacing: ".05em",
                }}
              >
                {thisLog.delay_reason
                  ? "EDIT DELAY REASON"
                  : "ADD DELAY REASON"}
              </button>
            );
          })()}
      </div>
    </div>
  );
}

function AutocompleteInput({
  name,
  placeholder,
  defaultValue = "",
  suggestions,
  onValueChange,
}) {
  const list = Array.isArray(suggestions) ? suggestions : [];
  const inputRef = useRef(null);
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);

  // clear our query state when the parent <form> is reset after saving
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setQuery("");
      setOpen(false);
      setHi(-1);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  const q = query.trim().toLowerCase();
  const matches = (() => {
    if (!q) return list.slice(0, 8);
    const starts = [];
    const contains = [];
    for (const s of list) {
      const l = s.toLowerCase();
      if (l === q) continue; // exact match already typed
      if (l.startsWith(q)) starts.push(s);
      else if (l.includes(q)) contains.push(s);
    }
    return [...starts, ...contains].slice(0, 8);
  })();

  function pick(value) {
    if (inputRef.current) inputRef.current.value = value;
    setQuery(value);
    setOpen(false);
    setHi(-1);
    onValueChange?.(value);
  }

  function onKeyDown(e) {
    if (!open || matches.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => (h + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => (h <= 0 ? matches.length - 1 : h - 1));
    } else if (e.key === "Enter" && hi >= 0) {
      e.preventDefault();
      pick(matches[hi]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div style={{ position: "relative" }}>
      <input
        ref={inputRef}
        name={name}
        placeholder={placeholder}
        defaultValue={defaultValue}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setHi(-1);
          onValueChange?.(e.target.value);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {open && matches.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            zIndex: 50,
            marginTop: -8,
            background: "var(--bg1)",
            border: "1px solid var(--amber)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,.5)",
            maxHeight: 220,
            overflowY: "auto",
            padding: 4,
          }}
        >
          {matches.map((s, i) => (
            <div
              key={s}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              onMouseEnter={() => setHi(i)}
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                fontSize: 13,
                cursor: "pointer",
                background: i === hi ? "var(--bg3)" : "transparent",
                color: "var(--text-pri)",
              }}
            >
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Shared field sections (used in both create & edit forms) ────────
function JobFields({
  job,
  suggestions = {},
  prontoValue,
  onProntoChange,
  prontoHint = false,
}) {
  const [laserEnabled, setLaserEnabled] = useState(!!job?.laser_cover_type);
  const [deliveryType, setDeliveryType] = useState(
    job?.delivery_type || "PRONTO",
  );

  return (
    <>
      <div className="r-grid-entry">
        {/* ───────────────── PRINTING ───────────────── */}
        <Sec title="1 – Printing" accent="var(--blue)">
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div>
              <label>Print Size</label>
              {/* Print Size */}
              <AutocompleteInput
                name="print_size"
                placeholder="12×30"
                defaultValue={job?.print_size || ""}
                suggestions={suggestions.print_size}
              />
            </div>

            <div>
              <label>Number of Pages</label>
              <input
                name="print_pages"
                placeholder="40"
                defaultValue={job?.print_pages || ""}
              />
            </div>
          </div>
        </Sec>

        {/* ───────────────── LASER CUTTING ───────────────── */}
        <Sec title="2 – COVERS" accent="var(--purple)">
          <div style={{ marginBottom: 12 }}>
            <label>Covers Required?</label>
            <select
              value={laserEnabled ? "YES" : "NO"}
              onChange={(e) => setLaserEnabled(e.target.value === "YES")}
            >
              <option value="NO">No</option>
              <option value="YES">Yes</option>
            </select>
          </div>

          {laserEnabled && (
            <div>
              <div>
                <label>Cover Type / Description</label>
                <AutocompleteInput
                  name="laser_cover_type"
                  placeholder="LC 129 / Acrylic"
                  defaultValue={job?.laser_cover_type || ""}
                  suggestions={suggestions.laser_cover_type}
                />
              </div>

              <div
                style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 7 }}
              >
                ℹ Filling this activates the Laser track.
              </div>
            </div>
          )}
        </Sec>

        {/* ───────────────── LAMINATING ───────────────── */}
        <Sec title="3 – Laminating" accent="var(--cyan)">
          <div>
            <label>Laminate Type</label>
            {/* Laminate Type */}
            <AutocompleteInput
              name="laminate_type"
              placeholder="Silky / Gloss / Matt"
              defaultValue={job?.laminate_type || ""}
              suggestions={suggestions.laminate_type}
            />
          </div>
        </Sec>

        {/* ───────────────── BINDING ───────────────── */}
        <Sec title="4 – Binding" accent="var(--green)">
          <div>
            <label>Rexing No / Type</label>
            {/* Rexing */}
            <AutocompleteInput
              name="bind_rexing_no"
              placeholder="SF10"
              defaultValue={job?.bind_rexing_no || ""}
              suggestions={suggestions.bind_rexing_no}
            />
          </div>
        </Sec>

        {/* ───────────────── BOX ───────────────── */}
        <Sec title="5 – Box" accent="#f59e0b">
          <div>
            <label>Box Type</label>
            {/* Box Type */}
            <AutocompleteInput
              name="box_type"
              placeholder="SF10 - 12x24"
              defaultValue={job?.box_type || ""}
              suggestions={suggestions.box_type}
            />
          </div>
        </Sec>

        {/* ───────────────── DELIVERY ───────────────── */}
        <Sec title="Delivery Type" accent="#ff009d">
          <div>
            <label>Delivery Type</label>
            <select
              name="delivery_type"
              value={deliveryType}
              onChange={(e) => setDeliveryType(e.target.value)}
            >
              <option value="PRONTO">PRONTO</option>
              <option value="CUSTOMER">CUSTOMER</option>
              <option value="PICKME">PICKME</option>
              <option value="BUS">BUS</option>
            </select>
          </div>
                        <textarea
                name="pronto_address"
                rows={5}
                placeholder={
                  "YASITH WIJESURIYA.\n305 / 2.\n IHALAYAGODA,\n IMBULGODA.\n0783498886"
                }
                {...(onProntoChange
                  ? {
                      value: prontoValue ?? "",
                      onChange: (e) => onProntoChange(e.target.value),
                    }
                  : { defaultValue: job?.pronto_address || "" })}
              />
              {prontoHint && (
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--green)",
                    marginTop: 4,
                    fontWeight: 700,
                  }}
                >
                  ✓ Address filled from Manage - you can still edit it.
                </div>
              )}
        </Sec>
      </div>

      <Sec title="Special Instructions">
        <div>
          <label>Notes for all departments</label>

          <textarea
            name="special_note"
            placeholder="Any special instructions…"
            defaultValue={job?.special_note || ""}
          />
        </div>
      </Sec>
    </>
  );
}
function AlbumTypeModal({ job, onConfirm }) {
  const [choice, setChoice] = useState("NORMAL");
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  async function confirm() {
    setSaving(true);
    try {
      await onConfirm(choice);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9300,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 28,
          width: "100%",
          maxWidth: 420,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 13,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 4,
            }}
          >
            One last thing
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {job.customer}
          </div>
        </div>
        <div
          style={{ fontSize: 15, fontWeight: 700, color: "var(--text-pri)" }}
        >
          What type of album is this?
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {ALBUM_TYPES.map((opt) => (
            <label
              key={opt.value}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 14px",
                background: choice === opt.value ? "var(--bg3)" : "transparent",
                border: `1px solid ${choice === opt.value ? "var(--amber)" : "var(--border)"}`,
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              <input
                type="radio"
                name="album_type"
                value={opt.value}
                checked={choice === opt.value}
                onChange={() => setChoice(opt.value)}
                style={{ width: 16, height: 16, margin: 0 }}
              />
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "var(--text-pri)",
                }}
              >
                {opt.value === "STORY"
                  ? " "
                  : opt.value === "REBIND"
                    ? " "
                    : ""}
                {opt.label}
              </span>
            </label>
          ))}
        </div>
        <button
          onClick={confirm}
          disabled={saving}
          style={{
            padding: "13px 0",
            background: "var(--amber)",
            color: "#000",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
          }}
        >
          {saving ? "Saving…" : "✓ Confirm"}
        </button>
      </div>
    </div>
  );
}

// ── Job card draft (auto-save of the half-filled create form) ─────────
const DRAFT_KEY = `ilab-job-draft:${ROLE}`;
const DRAFT_MAX_AGE_MS = 24 * 3600 * 1000; // forget drafts older than 24h

function hasDraftContent(d) {
  if (!d) return false;
  // priority / delivery_type always have default values, so ignore them
  return Object.entries(d).some(
    ([k, v]) =>
      !k.startsWith("_") &&
      k !== "priority" &&
      k !== "delivery_type" &&
      String(v || "").trim() !== "",
  );
}

function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (Date.now() - (d._t || 0) > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return hasDraftContent(d) ? d : null;
  } catch {
    return null;
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {}
}

function DraftRestoreModal({ draft, onRestore, onDiscard }) {
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9900,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--amber)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 400,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "var(--amber)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
            fontWeight: 800,
          }}
        >
          Unsaved Job Card Found
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-pri)" }}>
          Do you want to add your previous data?
        </div>
        <div
          style={{
            background: "var(--bg2)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "10px 12px",
            fontSize: 13,
            color: "var(--text-sec)",
            lineHeight: 1.6,
          }}
        >
          {draft.job_no && <div>Job No: <b>{draft.job_no}</b></div>}
          {draft.customer && <div>Studio: <b>{draft.customer}</b></div>}
          {draft.couple_name && <div>Couple: <b>{draft.couple_name}</b></div>}
          {!draft.job_no && !draft.customer && !draft.couple_name && (
            <div>Partly filled form</div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onRestore}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            OK
          </button>
          <button
            onClick={onDiscard}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--danger-bg)",
              color: "var(--red)",
              border: "1px solid var(--red)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Discard
          </button>
        </div>
      </div>
    </div>
  );
}

function EntryPage() {
  const { toasts, add } = useToast();
  const [busy, setBusy] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [editJob, setEditJob] = useState(null);
  const [deleteJob, setDeleteJob] = useState(null);
  const [printJob, setPrintJob] = useState(null);
  const [albumTypeJob, setAlbumTypeJob] = useState(null);

  const [suggestions, setSuggestions] = useState({});

  const [photographers, setPhotographers] = useState([]);
  const [prontoAddr, setProntoAddr] = useState("");
  const [prontoAuto, setProntoAuto] = useState(false);

  const [paymentJob, setPaymentJob] = useState(null);
  const [todayCount, setTodayCount] = useState(null);
  const [paymentBy, setPaymentBy] = useState("");
  const [knownPayments, setKnownPayments] = useState([]);
  const [showNewPayment, setShowNewPayment] = useState(false);
  const [showDayPlan, setShowDayPlan] = useState(false);
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(Date.now());
  const formRef = useRef(null);
  const editRef = useRef(null);
  // ── Draft handling ──
  const [draftPrompt, setDraftPrompt] = useState(() => readDraft()); // draft waiting for OK / Discard
  const [restored, setRestored] = useState(null); // values used as the form's defaults
  const [formKey, setFormKey] = useState(0); // changing it remounts the form

  function saveDraft() {
    if (draftPrompt) return; // don't overwrite the old draft while the popup is open
    const f = formRef.current;
    if (!f) return;
    const d = {};
    new FormData(f).forEach((v, k) => {
      d[k] = String(v);
    });
    d.payment_by = paymentBy;
    try {
      if (hasDraftContent(d))
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ ...d, _t: Date.now() }),
        );
      else localStorage.removeItem(DRAFT_KEY);
    } catch {}
  }

  // payment is React state (not a form field), so save when it changes
  useEffect(() => {
    saveDraft();
  }, [paymentBy]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleRestoreDraft() {
    const d = draftPrompt;
    setRestored(d);
    setProntoAddr(d.pronto_address || "");
    setProntoAuto(false);
    setPaymentBy(d.payment_by || "");
    if (d.payment_by) setShowNewPayment(true);
    setFormKey((k) => k + 1); // remount the form so defaults are applied
    setDraftPrompt(null);
  }

  function handleDiscardDraft() {
    clearDraft();
    setDraftPrompt(null);
  }
  const isMobile = useIsMobile();

  const EDIT_MS = 24 * 3600 * 1000; // edit window: 24 hours
  const DELETE_MS = 240_000; // delete window: 4 minutes
  const [editorName, setEditorName] = useState(
    () => localStorage.getItem(`ilab-editor-name:${ROLE}`) || "",
  );

  function fmtLeft(ms) {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  // ── UTC-safe helper - SQLite omits "Z", JS then parses as LOCAL time ────────
  function parseCreated(job) {
    const s = job.created_at;
    return new Date(s.endsWith("Z") ? s : s + "Z").getTime();
  }

  const reload = useCallback(async () => {
    try {
      const jobList = await api.jobs(false);
      setIfChanged(setJobs)(jobList);
    } catch {}
    try {
      const ds = await api.deptStats();
      setTodayCount((prev) => {
        const next = ds?.daily?.ENTRY ?? 0;
        return prev === next ? prev : next;
      });
    } catch {}
  }, []);

  usePolling(reload);

  const loadKnownPayments = useCallback(() => {
    api
      .knownPaymentNames()
      .then((pn) => setIfChanged(setKnownPayments)(pn?.names || []))
      .catch(() => {});
  }, []);

  const loadSuggestions = useCallback(() => {
    api
      .jobFieldSuggestions()
      .then((d) => setIfChanged(setSuggestions)(d || {}))
      .catch(() => {});
  }, []);

  const loadPhotographers = useCallback(() => {
    api
      .photographers()
      .then((d) => setIfChanged(setPhotographers)(d || []))
      .catch(() => {});
  }, []);

  // initial load of both lists (loadSuggestions is defined above, so this is safe)
  useEffect(() => {
    loadKnownPayments();
    loadSuggestions();
    loadPhotographers();
  }, [loadKnownPayments, loadSuggestions, loadPhotographers]);

  // Tick every second to drive countdown + auto-hide
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-close edit modal if the 24h window expires while it is open
  useEffect(() => {
    if (!editJob) return;
    const elapsed = now - parseCreated(editJob);
    if (elapsed >= EDIT_MS) {
      setEditJob(null);
      add("Edit window (24h) expired. Job is now locked.", "error");
    }
  }, [now, editJob]);

  // Auto-close delete modal if the 4-minute window expires while it is open
  useEffect(() => {
    if (!deleteJob) return;
    const elapsed = now - parseCreated(deleteJob);
    if (elapsed >= DELETE_MS) {
      setDeleteJob(null);
      add("Delete window expired. Job can no longer be deleted.", "error");
    }
  }, [now, deleteJob]);

  // ── Helpers ──────────────────────────────────────────────────────────
  function isInProduction(job) {
    return (
      job.status_printing !== "PENDING" ||
      job.status_laminating !== "PENDING" ||
      job.status_binding !== "PENDING" ||
      (job.status_laser_cutting !== "PENDING" &&
        job.status_laser_cutting !== "SKIPPED")
    );
  }

  // Editable for 24h, even if the job is already in production
  function isEditable(job) {
    return now - parseCreated(job) < EDIT_MS;
  }

  // Delete: only first 4 minutes AND not yet in production
  function isDeletable(job) {
    return now - parseCreated(job) < DELETE_MS && !isInProduction(job);
  }

  // ── Create ────────────────────────────────────────────────────────────
  async function handleSubmit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const job_no = (fd.get("job_no") || "").trim();
    const customer = (fd.get("customer") || "").trim();
    const dele_date = (fd.get("dele_date") || "").trim();
    if (!job_no || !customer || !dele_date) {
      add("Job No, Customer, and Delivery Date are required.", "error");
      return;
    }
    setBusy(true);
    try {
      const created = await api.createJob({
        job_no,
        customer,
        couple_name: fd.get("couple_name") || "",
        order_no: fd.get("order_no") || "",
        dele_date: new Date(dele_date).toISOString(),
        priority: fd.get("priority") || "NORMAL",
        delivery_type: fd.get("delivery_type") || "PRONTO",
        pronto_address:
          (fd.get("delivery_type") || "PRONTO") === "PRONTO"
            ? (fd.get("pronto_address") || "").trim()
            : "",
        special_note: fd.get("special_note") || "",
        print_size: fd.get("print_size") || "",
        print_pages: fd.get("print_pages") || "",
        laser_cover_type: fd.get("laser_cover_type") || "",
        laminate_type: fd.get("laminate_type") || "",
        bind_rexing_no: fd.get("bind_rexing_no") || "",
        box_type: fd.get("box_type") || "",
        payment_by: paymentBy.trim() || "",
      });
      add(`✓ Job #${job_no} created.`, "success");

      // job saved -> the draft is no longer needed
      clearDraft();
      setRestored(null);
      setFormKey((k) => k + 1); // remount = completely empty form
      setProntoAddr("");
      setProntoAuto(false);
      setPaymentBy("");
      setShowNewPayment(false);

      reload();
      loadKnownPayments();
      loadSuggestions();
      setAlbumTypeJob(created);
    } catch (err) {
      add(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleAlbumTypeConfirm(type) {
    const job = albumTypeJob;
    try {
      await api.setAlbumType(job.id, type);
      add(
        `✓ Marked as ${ALBUM_TYPES.find((a) => a.value === type)?.label}`,
        "success",
      );
      setPrintJob({ ...job, album_type: type }); // ← opens the print chooser
    } catch (err) {
      add(err.message, "error");
    } finally {
      setAlbumTypeJob(null);
      reload();
    }
  }

  // ── Edit save ─────────────────────────────────────────────────────────
  async function handleEditSave(e) {
    e.preventDefault();
    if (!isEditable(editJob)) {
      add("Edit window (24h) expired. Job is now locked.", "error");
      setEditJob(null);
      return;
    }
    if (!editorName.trim()) {
      add("Please enter your name before saving.", "error");
      return;
    }
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await api.updateJob(editJob.id, {
        edited_by: editorName.trim(),
        couple_name: fd.get("couple_name") || "",
        order_no: fd.get("order_no") || "",
        dele_date: new Date(fd.get("dele_date")).toISOString(),
        priority: fd.get("priority"),
        delivery_type: fd.get("delivery_type"),
        pronto_address:
          fd.get("delivery_type") === "PRONTO"
            ? (fd.get("pronto_address") || "").trim()
            : "",
        special_note: fd.get("special_note") || "",
        print_size: fd.get("print_size") || "",
        print_pages: fd.get("print_pages") || "",
        laser_cover_type: fd.get("laser_cover_type") || "",
        laminate_type: fd.get("laminate_type") || "",
        bind_rexing_no: fd.get("bind_rexing_no") || "",
        box_type: fd.get("box_type") || "",
      });
      try {
        localStorage.setItem(`ilab-editor-name:${ROLE}`, editorName.trim());
      } catch {}
      add(`✓ Job #${editJob.job_no} updated.`, "success");
      setEditJob(null);
      reload();
      loadSuggestions();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  // ── Delete ────────────────────────────────────────────────────────────
  async function handleDelete() {
    if (!isDeletable(deleteJob)) {
      add("Delete window expired. Job is now locked.", "error");
      setDeleteJob(null);
      return;
    }
    try {
      await api.deleteJob(deleteJob.id);
      add(`Deleted #${deleteJob.job_no}`, "info");
      setDeleteJob(null);
      reload();
    } catch (err) {
      add(err.message, "error");
    }
  }

  // Studio name typed/picked -> fill Pronto address from the Manage list
  function handleCustomerChange(value) {
    const key = value.trim().toLowerCase();
    const match = key
      ? photographers.find((p) => p.name.trim().toLowerCase() === key)
      : null;
    if (match?.pronto_address) {
      setProntoAddr(match.pronto_address);
      setProntoAuto(true);
    } else if (prontoAuto) {
      setProntoAddr("");
      setProntoAuto(false);
    }
    saveDraft(); // picking from the suggestion list doesn't fire onInput
  }

  // Only registered (Manage) photographers are suggested
  const customerSuggestions = photographers.map((p) => p.name);

  // ── Editable jobs (filtered list - re-evaluated every second via `now`) ──────
  const editableJobs = jobs.filter(isEditable);

  return (
    <>
      <Shell
        title="JOB ENTRY"
        accent="var(--amber)"
        topRightPrimary={
          <>
            {ROLE !== "PRINTING" && (
              <button
                onClick={() => navigate("/manage")}
                style={{
                  padding: isMobile ? "6px 10px" : "8px 14px",
                  background: "var(--bg3)",
                  color: "var(--cyan)",
                  border: "1px solid var(--cyan)",
                  borderRadius: 6,
                  fontWeight: 800,
                  cursor: "pointer",
                  fontSize: isMobile ? 11 : 13,
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  whiteSpace: "nowrap",
                }}
              >
                <Users size={14} /> Manage
              </button>
            )}
            <button
              onClick={() => setShowDayPlan(true)}
              style={{
                padding: isMobile ? "6px 10px" : "8px 14px",
                background: "var(--bg3)",
                color: "var(--text-pri)",
                border: "1px solid var(--border)",
                borderRadius: 6,
                fontWeight: 800,
                cursor: "pointer",
                fontSize: isMobile ? 11 : 13,
                display: "flex",
                alignItems: "center",
                gap: 5,
                whiteSpace: "nowrap",
              }}
            >
              <Calendar size={14} /> {isMobile ? "Day Plan" : "Create Day Plan"}
            </button>
          </>
        }
        topRight={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: isMobile ? 5 : 8,
                background: "var(--success-bg)",
                border: "1px solid var(--success-border)",
                borderRadius: 8,
                padding: isMobile ? "2px 8px 2px 6px" : "2px 10px 2px 8px",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--fd)",
                  fontSize: isMobile ? 28 : 38,
                  fontWeight: 900,
                  lineHeight: 1,
                  color: todayCount > 0 ? "var(--green)" : "var(--text-dim)",
                  minWidth: "1.6em",
                  display: "inline-block",
                  textAlign: "right",
                }}
              >
                {todayCount ?? "-"}
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span
                  style={{
                    fontSize: isMobile ? 9 : 11,
                    fontWeight: 800,
                    color: "var(--green)",
                    textTransform: "uppercase",
                    letterSpacing: ".1em",
                    lineHeight: 1,
                  }}
                >
                  ISSUED
                </span>
                <span
                  style={{
                    fontSize: isMobile ? 7 : 9,
                    fontWeight: 600,
                    color: "var(--success-text)",
                    textTransform: "uppercase",
                    letterSpacing: ".1em",
                    lineHeight: 1,
                  }}
                >
                  TODAY
                </span>
              </div>
            </div>
          </div>
        }
      >
        <DeptCompletedDropdown
          deptKey="ENTRY"
          title="Dispatched Today"
          accent="var(--amber)"
          mrb="10px"
          addToast={add}
          showBreakdown={true}
        />
        {/* ── Create form ── */}
        {/* ── Create form ── */}
        <form
          key={formKey}
          ref={formRef}
          onSubmit={handleSubmit}
          onInput={saveDraft}
          autoComplete="off"
          style={{
            maxWidth: 900,
            display: "flex",
            flexDirection: "column",
            gap: 14,
            marginBottom: 32,
          }}
        >
          <Sec title="Job Header">
            <div className="r-grid-3" style={{ marginBottom: 14 }}>
              <div>
                <label>Job No *</label>
                <input
                  name="job_no"
                  placeholder="JOB-0001"
                  defaultValue={restored?.job_no || ""}
                />
              </div>
              <div>
                <label>Photographer / Studio *</label>
                <AutocompleteInput
                  name="customer"
                  placeholder="Studio name"
                  defaultValue={restored?.customer || ""}
                  suggestions={customerSuggestions}
                  onValueChange={handleCustomerChange}
                />
              </div>
              <div>
                <label>Couple Name</label>
                <input
                  name="couple_name"
                  placeholder="Optional"
                  defaultValue={restored?.couple_name || ""}
                />
              </div>
            </div>
            <div className="r-grid-3">
              <div>
                <label>Order No</label>
                <input
                  name="order_no"
                  placeholder="Optional"
                  defaultValue={restored?.order_no || ""}
                />
              </div>
              <div>
                <label>Delivery Date *</label>
                <input
                  name="dele_date"
                  type="date"
                  defaultValue={restored?.dele_date || ""}
                />
              </div>
              <div>
                <label>Priority</label>
                <select
                  name="priority"
                  defaultValue={restored?.priority || "NORMAL"}
                >
                  <option value="NORMAL">NORMAL</option>
                  <option value="URGENT">URGENT</option>
                </select>
              </div>
            </div>
          </Sec>

          <JobFields
            job={restored}
            suggestions={suggestions}
            prontoValue={prontoAddr}
            prontoHint={prontoAuto}
            onProntoChange={(v) => {
              setProntoAddr(v);
              setProntoAuto(false);
            }}
          />

          <Sec title="Payment (Optional)" accent="#16a34a">
            <div>
              <label>
                Payment Taken By{" "}
                <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
                  (leave blank if not paid yet)
                </span>
              </label>
              {knownPayments.length > 0 && !showNewPayment ? (
                <select
                  value={paymentBy}
                  onChange={(e) => {
                    if (e.target.value === "__new__") {
                      setShowNewPayment(true);
                      setPaymentBy("");
                    } else setPaymentBy(e.target.value);
                  }}
                  style={{ margin: 0 }}
                >
                  <option value="">-- Not taken yet --</option>
                  {knownPayments.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                  <option value="__new__">+ Type a new name</option>
                </select>
              ) : (
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    value={paymentBy}
                    onChange={(e) =>
                      setPaymentBy(
                        e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                      )
                    }
                    placeholder="Leave blank if not paid yet"
                  />
                  {knownPayments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewPayment(false);
                        setPaymentBy("");
                      }}
                      style={{
                        padding: "0 10px",
                        background: "var(--bg3)",
                        color: "var(--text-sec)",
                        border: "1px solid var(--border)",
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                    >
                      ← Back
                    </button>
                  )}
                </div>
              )}
            </div>
          </Sec>

          <button
            type="submit"
            disabled={busy}
            style={{
              padding: isMobile ? "14px 24px" : "16px 32px",
              background: busy ? "var(--bg3)" : "var(--amber)",
              color: busy ? "var(--text-dim)" : "var(--bg0)",
              borderRadius: 8,
              fontSize: isMobile ? 17 : 20,
              fontWeight: 900,
              letterSpacing: ".08em",
              width: "100%",
              boxShadow: "0 4px 24px rgba(245,166,35,.2)",
            }}
          >
            {busy ? "CREATING JOB CARD…" : "CREATE JOB CARD"}
          </button>
        </form>

        {/* ── Editable jobs list ── */}
        <div style={{ marginBottom: 24 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: ".12em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              marginBottom: 10,
              display: "flex",
              alignItems: "center",
              gap: 8,
              border: "1px solid var(--amber)",
              borderRadius: 8,
              padding: "4px 12px",
              width: "fit-content",
            }}
          >
            RECENT JOB CARDS - EDIT (24h) / DELETE (4 min)
          </div>

          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search recent job cards…"
          />

          {editableJobs.filter((j) => matchesSearch(j, search)).length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "32px 0",
                color: "var(--text-dim)",
                fontFamily: "var(--fd)",
                letterSpacing: ".06em",
              }}
            >
              {search ? "NO MATCHING JOBS" : "NO EDITABLE JOBS"}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {editableJobs
                .filter((j) => matchesSearch(j, search))
                .map((job) => {
                  const days = Math.ceil(
                    (new Date(job.dele_date) - new Date()) / 86400000,
                  );
                  const elapsed = now - parseCreated(job);
                  const remaining = Math.max(0, EDIT_MS - elapsed);
                  const urgent = remaining < 3600000; // last hour
                  const canDelete = isDeletable(job);

                  return (
                    <div
                      key={job.id}
                      style={{
                        background: "var(--bg2)",
                        border: `1px solid ${urgent ? "var(--red)" : "var(--border)"}`,
                        borderRadius: 8,
                        padding: "12px 14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                        transition: "border-color 0.3s",
                      }}
                    >
                      {/* Job info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontFamily: "var(--fm)",
                              fontSize: 15,
                              color: "var(--amber)",
                              fontWeight: 800,
                            }}
                          >
                            {job.job_no}
                          </span>
                          {job.priority === "URGENT" && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 6px",
                                borderRadius: 3,
                                background: "var(--red)",
                                color: "#000",
                                fontWeight: 800,
                              }}
                            >
                              <Flame size={18} color={"#ffa600"} /> URGENT
                            </span>
                          )}
                          <span
                            style={{
                              fontSize: 13,
                              color: "var(--text-pri)",
                              fontWeight: 600,
                            }}
                          >
                            {job.customer}
                          </span>
                          {job.couple_name && (
                            <span
                              style={{ fontSize: 11, color: "var(--text-sec)" }}
                            >
                              {job.couple_name}
                            </span>
                          )}
                          {job.payment_by && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 4,
                                background: "#062",
                                color: "var(--text-pri)",
                                fontWeight: 700,
                              }}
                            >
                              {job.payment_by}
                            </span>
                          )}
                          {job.edit_logs?.length > 0 && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: "2px 7px",
                                borderRadius: 4,
                                fontWeight: 800,
                                background: "var(--info-bg)",
                                color: "var(--cyan)",
                                border: "1px solid var(--cyan)",
                              }}
                            >
                              ✎ {job.edit_logs.length}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            marginTop: 3,
                            fontWeight: 600,
                            color:
                              days < 2
                                ? "var(--red)"
                                : days < 5
                                  ? "var(--amber)"
                                  : "var(--text-dim)",
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Calendar size={11} />
                          {new Date(job.dele_date).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                          {days < 0
                            ? ` - ${Math.abs(days)}d overdue`
                            : days === 0
                              ? " - Today!"
                              : days === 1
                                ? " - Tomorrow"
                                : ` - ${days}d`}
                        </div>
                      </div>

                      {/* Countdown + buttons */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexShrink: 0,
                        }}
                      >
                        {/* Edit-time-left badge */}
                        <div
                          title="Time left to edit"
                          style={{
                            padding: "5px 10px",
                            borderRadius: 5,
                            fontSize: 12,
                            fontWeight: 900,
                            fontFamily: "var(--fm)",
                            minWidth: 60,
                            textAlign: "center",
                            background: urgent ? "var(--danger-bg)" : "#1a1200",
                            color: urgent ? "var(--red)" : "var(--amber)",
                            border: `1px solid ${urgent ? "var(--red)" : "var(--warn-border)"}`,
                          }}
                        >
                          {fmtLeft(remaining)}
                        </div>

                        {/* Edit */}
                        <button
                          onClick={() => setEditJob(job)}
                          style={{
                            padding: "7px 14px",
                            fontSize: 12,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: "var(--bg3)",
                            color: "var(--amber)",
                            border: "1px solid var(--amber)",
                          }}
                        >
                          <Pen size={14} />
                        </button>

                        {/* Print */}
                        <button
                          onClick={() => setPrintJob(job)}
                          style={{
                            padding: "7px 14px",
                            fontSize: 12,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: "var(--bg3)",
                            color: "var(--cyan)",
                            border: "1px solid var(--cyan)",
                          }}
                        >
                          <Printer size={14} />
                        </button>

                        {/* Payment */}
                        <button
                          onClick={() => setPaymentJob(job)}
                          style={{
                            padding: "7px 14px",
                            fontSize: 12,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: job.payment_by
                              ? "var(--bg3)"
                              : "#035702",
                            color: job.payment_by ? "#16a34a" : "#fff",
                            border: `1px solid ${job.payment_by ? "#16a34a" : "#00ff3c"}`,
                          }}
                        >
                          💰
                        </button>

                        {/* Delete - only within first 4 min and not in production */}
                        {canDelete && !IS_SUPERVISOR && (
                          <button
                            onClick={() => setDeleteJob(job)}
                            style={{
                              padding: "7px 14px",
                              fontSize: 12,
                              fontWeight: 700,
                              borderRadius: 5,
                              background: "var(--danger-bg)",
                              color: "var(--red)",
                              border: "1px solid var(--red)",
                            }}
                          >
                            <Trash size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
        <LivePanel />
      </Shell>

      {/* ── Edit modal ── */}
      {editJob && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--overlay)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            zIndex: 9000,
            overflowY: "auto",
            padding: "20px 12px",
          }}
          onClick={() => setEditJob(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--bg1)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: 20,
              width: "100%",
              maxWidth: 860,
            }}
          >
            {/* Modal header with time-left */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-dim)",
                    textTransform: "uppercase",
                    letterSpacing: ".1em",
                    marginBottom: 4,
                  }}
                >
                  Edit Job Card
                </div>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: "var(--amber)",
                    fontFamily: "var(--fm)",
                  }}
                >
                  {editJob.job_no}
                </div>
                <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
                  {editJob.customer}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {(() => {
                  const remaining = Math.max(
                    0,
                    EDIT_MS - (now - parseCreated(editJob)),
                  );
                  return (
                    <div
                      style={{
                        padding: "6px 12px",
                        borderRadius: 6,
                        fontSize: 14,
                        fontWeight: 900,
                        fontFamily: "var(--fm)",
                        background: "#1a1200",
                        color: "var(--amber)",
                        border: "1px solid var(--warn-border)",
                      }}
                    >
                      ⏱ {fmtLeft(remaining)} left
                    </div>
                  );
                })()}
                <button
                  onClick={() => setEditJob(null)}
                  style={{
                    padding: "8px 14px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontWeight: 700,
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            {/* Read-only fields */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  background: "var(--bg3)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  padding: "10px 12px",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-dim)",
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                    marginBottom: 3,
                  }}
                >
                  Job No (cannot change)
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: "var(--text-pri)",
                    fontFamily: "var(--fm)",
                  }}
                >
                  {editJob.job_no}
                </div>
              </div>
              <div
                style={{
                  background: "var(--bg3)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  padding: "10px 12px",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-dim)",
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                    marginBottom: 3,
                  }}
                >
                  Photographer / Studio (cannot change)
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: "var(--text-pri)",
                  }}
                >
                  {editJob.customer}
                </div>
              </div>
            </div>

            <form
              key={editJob.id}
              ref={editRef}
              onSubmit={handleEditSave}
              autoComplete="off"
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              {/* ── Mandatory editor name ── */}
              <Sec title="Who is editing? *" accent="var(--cyan)">
                <label>Your name *</label>
                <input
                  value={editorName}
                  onChange={(e) =>
                    setEditorName(
                      e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                    )
                  }
                  placeholder="Enter your name (will be shown on the job card)"
                  required
                />
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-dim)",
                    marginTop: 6,
                  }}
                >
                  ℹ Your name, the time, and every changed field will be
                  recorded on this job card.
                </div>
              </Sec>

              <Sec title="Job Header">
                <div className="r-grid-3" style={{ marginBottom: 14 }}>
                  <div>
                    <label>Couple Name</label>
                    <input
                      name="couple_name"
                      defaultValue={editJob.couple_name || ""}
                    />
                  </div>
                  <div>
                    <label>Order No</label>
                    <input
                      name="order_no"
                      defaultValue={editJob.order_no || ""}
                    />
                  </div>
                  <div>
                    <label>Delivery Date *</label>
                    <input
                      name="dele_date"
                      type="date"
                      defaultValue={editJob.dele_date?.slice(0, 10)}
                      required
                    />
                  </div>
                </div>
                <div className="r-grid-3">
                  <div>
                    <label>Priority</label>
                    <select
                      name="priority"
                      defaultValue={editJob.priority || "NORMAL"}
                    >
                      <option value="NORMAL">NORMAL</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                </div>
              </Sec>
              <JobFields job={editJob} suggestions={suggestions} />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="submit"
                  disabled={busy}
                  style={{
                    flex: 1,
                    padding: "13px 0",
                    background: busy ? "var(--bg3)" : "var(--amber)",
                    color: busy ? "var(--text-dim)" : "#000",
                    borderRadius: 8,
                    fontSize: 15,
                    fontWeight: 800,
                  }}
                >
                  {busy ? "Saving…" : "✓ Save Changes"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditJob(null)}
                  style={{
                    padding: "13px 20px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontWeight: 700,
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete confirm modal ── */}
      {deleteJob && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--overlay)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9000,
          }}
          onClick={() => setDeleteJob(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--bg1)",
              border: "1px solid var(--red)",
              borderRadius: 12,
              padding: 24,
              width: "100%",
              maxWidth: 400,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--red)",
                    textTransform: "uppercase",
                    letterSpacing: ".1em",
                  }}
                >
                  ⚠ Confirm Delete
                </div>
                {/* Countdown inside delete modal (seconds) */}
                {(() => {
                  const secs = Math.ceil(
                    Math.max(0, DELETE_MS - (now - parseCreated(deleteJob))) /
                      1000,
                  );
                  return (
                    <div
                      style={{
                        padding: "4px 10px",
                        borderRadius: 5,
                        fontSize: 13,
                        fontWeight: 900,
                        fontFamily: "var(--fm)",
                        background: secs <= 15 ? "var(--danger-bg)" : "#1a1200",
                        color: secs <= 15 ? "var(--red)" : "var(--amber)",
                        border: `1px solid ${secs <= 15 ? "var(--red)" : "var(--warn-border)"}`,
                        animation:
                          secs <= 15 ? "blink 1s step-start infinite" : "none",
                      }}
                    >
                      ⏱ {secs}s
                    </div>
                  );
                })()}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: "var(--amber)",
                  fontFamily: "var(--fm)",
                }}
              >
                {deleteJob.job_no}
              </div>
              <div style={{ fontSize: 14, color: "var(--text-pri)" }}>
                {deleteJob.customer}
              </div>
              {deleteJob.couple_name && (
                <div style={{ fontSize: 12, color: "var(--text-sec)" }}>
                  {deleteJob.couple_name}
                </div>
              )}
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-dim)",
                  marginTop: 10,
                }}
              >
                This will permanently delete the job card and all its logs. This
                cannot be undone.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={handleDelete}
                style={{
                  flex: 1,
                  padding: "12px 0",
                  background: "var(--red)",
                  color: "var(--text-pri)",
                  borderRadius: 8,
                  fontWeight: 800,
                  fontSize: 15,
                }}
              >
                ✕ Yes, Delete
              </button>
              <button
                onClick={() => setDeleteJob(null)}
                style={{
                  padding: "12px 18px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontWeight: 700,
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Print modal ── */}
      {printJob && (
        <PrintJobCardModal job={printJob} onClose={() => setPrintJob(null)} />
      )}
      {showDayPlan && <DayPlanModal onClose={() => setShowDayPlan(false)} />}

      {albumTypeJob && (
        <AlbumTypeModal job={albumTypeJob} onConfirm={handleAlbumTypeConfirm} />
      )}

      {/* ── Payment modal ── */}
      {paymentJob && (
        <PaymentEditModal
          job={paymentJob}
          onClose={() => setPaymentJob(null)}
          onSaved={() => {
            setPaymentJob(null);
            reload();
            loadKnownPayments();
          }}
          addToast={add}
        />
      )}
      {draftPrompt && (
        <DraftRestoreModal
          draft={draftPrompt}
          onRestore={handleRestoreDraft}
          onDiscard={handleDiscardDraft}
        />
      )}
      {!IS_SUPERVISOR && <ChatWidget myDept="ENTRY" addToast={add} />}
      <ToastStack toasts={toasts} />
    </>
  );
}

// ── Station config ────────────────────────────────────────────────────────────
const STATION_CFG = {
  printing: {
    label: "PRINTING",
    dept: "PRINTING",
    accent: "var(--blue)",
    getAction(job) {
      if (job.status_printing === "PENDING")
        return { action: "start", label: " START PRINTING" };
      if (job.status_printing === "IN_PROGRESS")
        return { action: "complete", label: " MARK PRINTED - DONE" };
      return null;
    },
  },
  laminating: {
    label: "LAMINATING",
    dept: "LAMINATING",
    accent: "var(--cyan)",
    getAction(job) {
      if (job.status_laminating === "PENDING")
        return { action: "start", label: " START LAMINATING" };
      if (job.status_laminating === "IN_PROGRESS")
        return { action: "complete", label: " MARK LAMINATED - DONE" };
      return null;
    },
  },
  laser_cutting: {
    label: "LASER CUTTING",
    dept: "LASER_CUTTING",
    accent: "var(--purple)",
    getAction(job) {
      if (job.status_laser_cutting === "SKIPPED") return null;
      if (job.status_laser_cutting === "PENDING")
        return { action: "start", label: " START LASER CUT" };
      if (job.status_laser_cutting === "IN_PROGRESS")
        return { action: "complete", label: " MARK CUT DONE" };
      return null;
    },
  },
  binding: {
    label: "BINDING",
    dept: "BINDING",
    accent: "var(--green)",
    getAction(job) {
      if (!job.binding_unlocked) return null;
      if (job.status_binding === "PENDING")
        return { action: "start", label: "START BINDING" };
      if (job.status_binding === "IN_PROGRESS")
        return { action: "complete", label: "MARK BOUND - JOB COMPLETE" };
      return null;
    },
  },
};

// ── Station page ──────────────────────────────────────────────────────────────
const DEPTS = [
  {
    key: "PRINTING",
    label: "PRINT",
    dashLabel: "Printing",
    field: "status_printing",
    accentVar: "var(--blue)",
  },
  {
    key: "LASER_CUTTING",
    label: "LASER",
    dashLabel: "Laser Cut",
    field: "status_laser_cutting",
    accentVar: "var(--purple)",
  },
  {
    key: "LAMINATING",
    label: "LAMINATING",
    dashLabel: "Laminating",
    field: "status_laminating",
    accentVar: "var(--cyan)",
  },
  {
    key: "BINDING",
    label: "BIND",
    dashLabel: "Binding",
    field: "status_binding",
    accentVar: "var(--green)",
  },
];

const STEPS = DEPTS.map((d) => ({
  label: d.label,
  field: d.field,
  color: d.accentVar,
  dept: d.key,
}));
const DEPT_META = DEPTS.map((d) => ({
  key: d.key,
  label: d.dashLabel,
  accent: d.accentVar,
  field: d.field,
}));

function BottleneckRadar({ active, hideHeader = false }) {
  const isMobile = useIsMobile();

  const deptStats = DEPT_META.map((dept) => {
    const delayed = active.filter((job) =>
      job.logs?.some(
        (l) => l.department === dept.key && l.is_delayed && !l.exited_at,
      ),
    ).length;
    const inProgress = active.filter(
      (job) => job[dept.field] === "IN_PROGRESS",
    ).length;
    const pending = active.filter(
      (job) => job[dept.field] === "PENDING",
    ).length;
    return {
      ...dept,
      delayed,
      inProgress,
      pending,
      total: inProgress + pending,
    };
  });

  const sorted = [...deptStats].sort(
    (a, b) => b.delayed - a.delayed || b.total - a.total,
  );
  const maxTotal = Math.max(...deptStats.map((d) => d.total), 1);
  const worstDept = sorted[0];
  const hasBottleneck = worstDept.delayed > 0 || worstDept.total > 2;

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: `1px solid ${hasBottleneck && worstDept.delayed > 0 ? "var(--red)" : "var(--border)"}`,
              borderRadius: 10,
              padding: "14px 16px",
              boxShadow: "0 8px 30px rgba(0,0,0,0.20)",
            }
      }
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: hideHeader ? "flex-end" : "space-between",
          marginBottom: 12,
          flexWrap: "wrap",
          gap: 6,
        }}
      >
        {!hideHeader && (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                fontFamily: "var(--fd)",
                fontSize: 14,
                fontWeight: 1000,
                letterSpacing: ".1em",
                textTransform: "uppercase",
                color: "var(--text-pri)",
                textShadow: "var(--title-shadow)",
              }}
            >
              Bottleneck Radar
            </span>
          </div>
        )}
        {hasBottleneck && worstDept.delayed > 0 && (
          <span
            className="blink"
            style={{
              fontSize: 9,
              display: "flex",
              fontWeight: 600,
              gap: "2px",
              padding: "2px 7px",
              borderRadius: 4,
              background: "#ff0000",
              color: "var(--text-pri)",
              border: "1px solid #ffffff",
              letterSpacing: "0.08em",
            }}
          >
            <TriangleAlert size={12} />
            {worstDept.label.toUpperCase()}
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {sorted.map((dept) => {
          const barPct = maxTotal > 0 ? (dept.total / maxTotal) * 100 : 0;
          return (
            <div
              key={dept.key}
              style={{
                background: "var(--surface-sunken)",
                border: `1px solid ${dept.delayed > 0 ? "var(--red)" : "#787777"}`,
                boxShadow: "3px 4px 5px #181717",
                borderLeft: `3px solid ${dept.delayed > 0 ? "var(--red)" : dept.accent}`,
                borderRadius: 5,
                padding: "8px 10px",
                opacity: dept.total === 0 && dept.delayed === 0 ? 0.4 : 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                  marginBottom: 6,
                  flexWrap: isMobile ? "wrap" : "nowrap",
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: dept.accent,
                    textTransform: "uppercase",
                    letterSpacing: ".07em",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {dept.label}
                </span>
                <div
                  style={{
                    display: "flex",
                    gap: 4,
                    flexShrink: 0,
                    flexWrap: "nowrap",
                    alignItems: "center",
                  }}
                >
                  {dept.inProgress > 0 && (
                    <span
                      style={{
                        fontSize: isMobile ? 10 : 11,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 4,
                        background: "#d7a40b",
                        color: "var(--surface-sunken)",
                        border: "1px solid #ffffff",
                        whiteSpace: "nowrap",
                      }}
                    >
                      RUNNING : {dept.inProgress}
                    </span>
                  )}
                  {dept.pending > 0 && (
                    <span
                      style={{
                        fontSize: isMobile ? 10 : 11,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 4,
                        background: "var(--bg3)",
                        color: "var(--text-pri)",
                        border: "1px solid #ffffff",
                        whiteSpace: "nowrap",
                      }}
                    >
                      PENDING : {dept.pending}
                    </span>
                  )}
                  {dept.delayed > 0 && (
                    <span
                      style={{
                        fontSize: isMobile ? 10 : 11,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 4,
                        background: "#a12d2d",
                        color: "var(--surface-sunken)",
                        border: "1px solid #ffffff",
                        whiteSpace: "nowrap",
                      }}
                    >
                      DELAYED : {dept.delayed}
                    </span>
                  )}
                  {dept.total === 0 && dept.delayed === 0 && (
                    <span style={{ fontSize: 12, color: "var(--text-pri)" }}>
                      idle
                    </span>
                  )}
                </div>
              </div>
              {(dept.total > 0 || dept.delayed > 0) && (
                <div
                  style={{
                    width: "100%",
                    height: 5,
                    background: "var(--bg3)",
                    borderRadius: 3,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.max(0, Math.min(barPct, 100))}%`,
                      minWidth: dept.total > 0 ? 2 : 0,
                      background:
                        dept.delayed > 0
                          ? `linear-gradient(90deg, var(--red), ${dept.accent})`
                          : dept.accent,
                      borderRadius: 3,
                      transition: "width 0.4s ease",
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 2. DAILY GOAL RING ────────────────────────────────────────────────────────
// Completion rate for today: completed ÷ (completed + active) × 100
// Rendered as an SVG arc ring + fraction card, zero backend changes needed.

function DailyGoalRing({ active, done, hideHeader = false }) {
  const isMobile = useIsMobile();
  const completed = done.length;
  const total = completed + active.length;
  const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
  const R = isMobile ? 38 : 44;
  const size = isMobile ? 88 : 100;
  const CX = size / 2;
  const CY = size / 2;
  const circ = 2 * Math.PI * R;
  const fill = (rate / 100) * circ;
  const ringColor =
    rate < 40 ? "var(--amber)" : rate < 70 ? "var(--amber)" : "var(--green)";

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              borderRadius: 10,
              padding: "14px 16px",
              border: "1px solid var(--border)",
              boxShadow: "0 8px 30px rgba(0,0,0,0.20)",
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Daily Progress
          </span>
        </div>
      )}

      {/* CONTENT */}
      <div
        className="r-goal-inner"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: isMobile ? "wrap" : "nowrap",
        }}
      >
        {/* RING */}
        <div style={{ position: "relative", flexShrink: 0 }}>
          <svg
            width={size}
            height={size}
            style={{ transform: "rotate(-90deg)" }}
          >
            {/* background ring */}
            <circle
              cx={CX}
              cy={CY}
              r={R}
              fill="none"
              stroke="var(--bg3)"
              strokeWidth={8}
            />

            {/* progress ring */}
            <circle
              cx={CX}
              cy={CY}
              r={R}
              fill="none"
              stroke={ringColor}
              strokeWidth={8}
              strokeDasharray={`${fill} ${circ}`}
              strokeLinecap="round"
              style={{
                transition: "stroke-dasharray .4s ease",
                filter: "drop-shadow(0px 1px 2px rgba(0,0,0,0.9))",
              }}
            />
          </svg>

          {/* CENTER TEXT */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily: "var(--fm)",
                fontSize: isMobile ? 18 : 22,
                fontWeight: 900,
                color: ringColor,
                lineHeight: 1,
                textShadow: "var(--title-shadow)",
              }}
            >
              {rate}%
            </span>

            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: "var(--text-spec)",
                textTransform: "uppercase",
                letterSpacing: ".05em",
                marginTop: 2,
              }}
            >
              Today
            </span>
          </div>
        </div>

        {/* STATS */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            width: isMobile ? "100%" : "auto",
          }}
        >
          {[
            { label: "Completed", value: completed, color: "var(--green)" },
            { label: "Active", value: active.length, color: "var(--amber)" },
            { label: "Total", value: total, color: "var(--text-pri)" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                background: "var(--bg2)",
                border: `1px solid ${item.color}33`,
                borderLeft: `3px solid ${item.color}`,
                boxShadow: "3px 4px 5px #181717",
                borderRadius: 5,
                padding: isMobile ? "6px 10px" : "7px 14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                width: "100%",
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "var(--text-sec)",
                  textTransform: "uppercase",
                  letterSpacing: ".05em",
                }}
              >
                {item.label}
              </span>

              <span
                style={{
                  fontFamily: "var(--fm)",
                  fontSize: isMobile ? 15 : 17,
                  fontWeight: 900,
                  color: item.color,
                }}
              >
                {item.value}
              </span>
            </div>
          ))}

          {/* STATUS BAR (FIXED MOBILE WIDTH) */}
          <div
            style={{
              marginTop: 3,
              padding: isMobile ? "8px 14px" : "5px 10px",
              borderRadius: 5,
              textAlign: "center",
              fontSize: 12,
              fontWeight: 800,
              background:
                rate >= 80
                  ? "#002b14"
                  : rate >= 50
                    ? "#72520d"
                    : "var(--danger-bg)",

              color: ringColor,
              border: `1px solid ${ringColor}55`,
              textTransform: "uppercase",
              letterSpacing: ".05em",

              width: "100%",
              maxWidth: isMobile ? "100%" : "auto",
            }}
          >
            {total === 0
              ? "No Jobs Yet"
              : rate === 100
                ? "Perfect Day"
                : rate >= 80
                  ? "Excellent"
                  : rate >= 50
                    ? "Steady"
                    : "Pay Attention!"}
          </div>
        </div>
      </div>
    </div>
  );
}

function AlbumCountPanel({ hideHeader = false }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    const load = () =>
      apiFetch(`/api/stats/albums?year=${year}&month=${month}`)
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
      const t = setInterval(() => !document.hidden && load(), 60_000);
    return () => clearInterval(t);
  }, [year, month]);

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              gridColumn: isMobile ? "1" : "1 / -1",
            }
      }
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: hideHeader ? "flex-end" : "space-between",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        {!hideHeader && (
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Albums Produced
          </span>
        )}
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <select
            value={month}
            onChange={(e) => setMonth(+e.target.value)}
            style={{
              width: "auto",
              margin: 0,
              fontSize: 12,
              padding: "5px 8px",
            }}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {new Date(2000, i).toLocaleDateString("en-GB", {
                  month: "short",
                })}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(+e.target.value)}
            style={{
              width: "auto",
              margin: 0,
              fontSize: 12,
              padding: "5px 8px",
            }}
          >
            {[now.getFullYear(), now.getFullYear() - 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Count display */}
      {data ? (
        <div
          style={{
            background: "var(--bg2)",
            border: "1px solid var(--green)33",
            borderTop: "3px solid var(--green)",
            borderRadius: 8,
            padding: isMobile ? "20px 16px" : "24px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          {/* Left side */}
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: isMobile ? 48 : 56,
                height: isMobile ? 48 : 56,
                borderRadius: 10,
                background: "var(--green)" + "22",
                border: "1px solid var(--green)" + "44",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <BookOpen size={isMobile ? 22 : 26} color="var(--green)" />
            </div>
            <div>
              <div
                style={{
                  fontSize: isMobile ? 13 : 14,
                  fontWeight: 700,
                  color: "var(--text-pri)",
                }}
              >
                Total Albums Completed
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-pri)",
                  marginTop: 3,
                }}
              >
                {monthLabel}
              </div>
            </div>
          </div>

          {/* Right side - big number */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
            }}
          >
            <span
              style={{
                fontFamily: "var(--fd)",
                fontSize: isMobile ? 35 : 30,
                fontWeight: 900,
                lineHeight: 1,
                color: data.total > 0 ? "var(--green)" : "var(--text-dim)",
                textShadow: "var(--title-shadow)",
              }}
            >
              {data.total}
            </span>
            <span
              style={{
                fontSize: 11,
                color: "var(--text-pri)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
                marginTop: 2,
              }}
            >
              {data.total === 1 ? "album" : "albums"}
            </span>
          </div>
        </div>
      ) : (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 13,
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      )}
    </div>
  );
}

function OperatorStatRow({
  row,
  accent,
  dept,
  field,
  year,
  month,
  isMobile,
  isTop,
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [viewJob, setViewJob] = useState(null); // ← NEW
  const [loadingJob, setLoadingJob] = useState(null); // ← NEW (id currently loading, for a spinner state if you want)

  function load(pg) {
    setLoading(true);
    api
      .operatorJobs(dept, field, row.operator_name, year, month, pg)
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setPage(1);
    load(1);
  }

  function changePage(pg) {
    setPage(pg);
    load(pg);
  }

  async function openFullJob(jobId) {
    // ← NEW
    setLoadingJob(jobId);
    try {
      const full = await api.getJob(jobId);
      setViewJob(full);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingJob(null);
    }
  }

  return (
    <div
      style={{
        background: isTop ? accent + "11" : "var(--bg2)",
        border: `1px solid ${isTop ? accent + "44" : "var(--border)"}`,
        borderLeft: `3px solid ${isTop ? accent : "var(--border)"}`,
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <button
        onClick={toggle}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 10px",
          background: "transparent",
          textAlign: "left",
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: isMobile ? 13 : 14,
              fontWeight: 700,
              color: "var(--text-pri)",
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            {row.operator_name}
            {isTop && (
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  padding: "1px 6px",
                  borderRadius: 3,
                  background: accent,
                  color: "#000",
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                TOP
              </span>
            )}
          </div>
          {row.under_whom && (
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                marginTop: 2,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span style={{ color: "var(--text-dim)" }}>LOADED BY </span>
              <span style={{ color: "var(--text-sec)", fontWeight: 600 }}>
                {row.under_whom}
              </span>
            </div>
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ textAlign: "right" }}>
            <div
              style={{
                fontFamily: "var(--fd)",
                fontSize: isMobile ? 24 : 28,
                fontWeight: 900,
                lineHeight: 1,
                color: accent,
                textShadow: "var(--title-shadow)",
              }}
            >
              {row.count}
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-pri)",
                textTransform: "uppercase",
                letterSpacing: ".06em",
              }}
            >
              job{row.count !== 1 ? "s" : ""}
            </div>
          </div>
          <ChevronDown
            size={14}
            style={{
              color: "var(--text-dim)",
              transition: "transform .2s ease",
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
              flexShrink: 0,
            }}
          />
        </div>
      </button>

      {open && (
        <div
          className="si"
          style={{
            padding: "0 10px 10px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          {loading && (
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                padding: "4px 0",
              }}
            >
              Loading…
            </div>
          )}
          {data && !loading && (
            <>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {data.total} job{data.total !== 1 ? "s" : ""}
              </div>
              {data.jobs.length === 0 ? (
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-dim)",
                    padding: "4px 0",
                  }}
                >
                  No jobs found.
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    maxHeight: 220,
                    overflowY: "auto",
                  }}
                >
                  {data.jobs.map((j, idx) => (
                    <button
                      key={j.id ?? idx}
                      onClick={() => openFullJob(j.id)}
                      disabled={!j.id || loadingJob === j.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: "var(--bg2)",
                        border: "1px solid var(--border)",
                        borderRadius: 4,
                        padding: "6px 10px",
                        gap: 8,
                        textAlign: "left",
                        cursor: j.id ? "pointer" : "default",
                        opacity: loadingJob === j.id ? 0.6 : 1,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--fm)",
                          fontSize: 12,
                          fontWeight: 800,
                          color: accent,
                          flexShrink: 0,
                        }}
                      >
                        {loadingJob === j.id ? "…" : j.job_no}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          color: "var(--text-sec)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {j.customer}
                        {j.couple_name ? ` / ${j.couple_name}` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {data.pages > 1 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    marginTop: 2,
                  }}
                >
                  <button
                    onClick={() => changePage(Math.max(1, page - 1))}
                    disabled={page === 1}
                    style={{
                      padding: "3px 9px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    ◀
                  </button>
                  <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
                    {page}/{data.pages}
                  </span>
                  <button
                    onClick={() => changePage(Math.min(data.pages, page + 1))}
                    disabled={page === data.pages}
                    style={{
                      padding: "3px 9px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    ▶
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={() => {}}
        />
      )}
    </div>
  );
}

function OperatorStatSection({
  icon,
  label,
  accent,
  rows,
  dept,
  field,
  monthLabel,
  year,
  month,
  isMobile,
}) {
  return (
    <div
      style={{
        background: "var(--bg2)",
        border: `1px solid ${accent}50`,
        borderTop: `3px solid ${accent}`,
        borderRadius: 8,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: accent,
              textTransform: "uppercase",
              letterSpacing: ".1em",
              lineHeight: 1,
            }}
          >
            {label}
          </div>
          <div
            style={{
              fontSize: 12,
              color: "var(--text-pri)",
              marginTop: 2,
              letterSpacing: ".04em",
            }}
          >
            {monthLabel}
          </div>
        </div>
        <div style={{ marginLeft: "auto" }}>
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 11,
              fontWeight: 700,
              color: rows.length > 0 ? accent : "var(--text-dim)",
              background: accent + "11",
              border: `1px solid ${accent}33`,
              borderRadius: 4,
              padding: "2px 8px",
            }}
          >
            {rows.length} name{rows.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "16px 0",
            color: "var(--text-dim)",
            fontSize: 12,
            fontFamily: "var(--fd)",
            letterSpacing: ".06em",
          }}
        >
          NO DATA
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[...rows]
            .sort((a, b) => b.count - a.count)
            .map((r, i) => (
              <OperatorStatRow
                key={r.operator_name + "-" + i}
                row={r}
                accent={accent}
                dept={dept}
                field={field}
                year={year}
                month={month}
                isMobile={isMobile}
                isTop={i === 0 && rows.length > 1}
              />
            ))}
        </div>
      )}
    </div>
  );
}

function OperatorStatsPanel({ hideHeader = false }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState(null);
  const [expandedDept, setExpandedDept] = useState(null); // "PRINTING" | "LAMINATING" | "LASER_CUTTING" | null
  const isMobile = useIsMobile();

  useEffect(() => {
    const load = () =>
      apiFetch(`/api/stats/operators?year=${year}&month=${month}`)
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
      const t = setInterval(() => !document.hidden && load(), 60_000);
    return () => clearInterval(t);
  }, [year, month]);

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  const DEPTS = [
    {
      key: "PRINTING",
      label: "Printing",
      accent: "#0c64f1",
      icon: <Printer size={16} color="#0c64f1" />,
    },
    {
      key: "LAMINATING",
      label: "Laminating",
      accent: "#06b6d4",
      icon: <BookOpen size={16} color="#06b6d4" />,
    },
    {
      key: "LASER_CUTTING",
      label: "Laser Cutting",
      accent: "#8616f0",
      icon: <Scissors size={16} color="#8616f0" />,
    },
  ];

  function countFor(deptKey) {
    const d = data?.[deptKey];
    if (!d) return 0;
    if (deptKey === "PRINTING")
      return (d.operators || []).reduce((s, r) => s + r.count, 0);
    if (deptKey === "LAMINATING")
      return (d.operators || []).reduce((s, r) => s + r.count, 0);
    return (d.operators || []).reduce((s, r) => s + r.count, 0);
  }

  function toggleDept(key) {
    setExpandedDept((prev) => (prev === key ? null : key));
  }

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              gridColumn: isMobile ? "1" : "1 / -1",
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Operator Activity
          </span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select
              value={month}
              onChange={(e) => setMonth(+e.target.value)}
              style={{
                width: "auto",
                margin: 0,
                fontSize: 12,
                padding: "5px 8px",
              }}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {new Date(2000, i).toLocaleDateString("en-GB", {
                    month: "short",
                  })}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(+e.target.value)}
              style={{
                width: "auto",
                margin: 0,
                fontSize: 12,
                padding: "5px 8px",
              }}
            >
              {[now.getFullYear(), now.getFullYear() - 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 13,
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {DEPTS.map((dept) => {
            const isOpen = expandedDept === dept.key;
            const deptData = data[dept.key];
            const total = countFor(dept.key);

            return (
              <div
                key={dept.key}
                style={{
                  background: "var(--bg2)",
                  border: `1px solid ${dept.accent}50`,
                  borderLeft: `4px solid ${dept.accent}`,
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={() => toggleDept(dept.key)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 14px",
                    background: "transparent",
                    textAlign: "left",
                    gap: 10,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <ChevronDown
                      size={16}
                      style={{
                        color: "var(--text-dim)",
                        transition: "transform .2s ease",
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        flexShrink: 0,
                      }}
                    />
                    {dept.icon}
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        color: dept.accent,
                        textTransform: "uppercase",
                        letterSpacing: ".06em",
                      }}
                    >
                      {dept.label}
                    </span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div
                      style={{
                        fontFamily: "var(--fd)",
                        fontSize: 20,
                        fontWeight: 900,
                        color: dept.accent,
                        lineHeight: 1,
                      }}
                    >
                      {total}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: "var(--text-dim)",
                        textTransform: "uppercase",
                        letterSpacing: ".08em",
                      }}
                    >
                      jobs
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 14px 14px",
                      display: "grid",
                      gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                      gap: 12,
                    }}
                  >
                    {dept.key === "PRINTING" && (
                      <>
                        <OperatorStatSection
                          icon={<Printer size={16} color="#0c64f1" />}
                          label="Printers"
                          accent="#0c64f1"
                          rows={deptData?.operators || []}
                          dept="PRINTING"
                          field="operator_name"
                          monthLabel={monthLabel}
                          year={year}
                          month={month}
                          isMobile={isMobile}
                        />
                        <OperatorStatSection
                          icon={<FileUp size={16} color="#0c64f1" />}
                          label="Loaded By"
                          accent="#0c64f1"
                          rows={deptData?.loaders || []}
                          dept="PRINTING"
                          field="under_whom"
                          monthLabel={monthLabel}
                          year={year}
                          month={month}
                          isMobile={isMobile}
                        />
                      </>
                    )}
                    {dept.key === "LAMINATING" && (
                      <>
                        <OperatorStatSection
                          icon={<BookOpen size={16} color="#06b6d4" />}
                          label="Accubind By"
                          accent="#06b6d4"
                          rows={deptData?.operators || []}
                          dept="LAMINATING"
                          field="operator_name"
                          monthLabel={monthLabel}
                          year={year}
                          month={month}
                          isMobile={isMobile}
                        />
                        <OperatorStatSection
                          icon={<Check size={16} color="#22c55e" />}
                          label="Laminated By"
                          accent="#22c55e"
                          rows={deptData?.finishers || []}
                          dept="LAMINATING"
                          field="laminated_by"
                          monthLabel={monthLabel}
                          year={year}
                          month={month}
                          isMobile={isMobile}
                        />
                      </>
                    )}
                    {dept.key === "LASER_CUTTING" && (
                      <div style={{ gridColumn: isMobile ? "1" : "1 / -1" }}>
                        <OperatorStatSection
                          icon={<Scissors size={16} color="#8616f0" />}
                          label="Laser Operators"
                          accent="#8616f0"
                          rows={deptData?.operators || []}
                          dept="LASER_CUTTING"
                          field="operator_name"
                          monthLabel={monthLabel}
                          year={year}
                          month={month}
                          isMobile={isMobile}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OperatorIdentityModal({ dept, onConfirm, onCancel }) {
  const [name, setName] = useState("");
  const [underWhom, setUnder] = useState("");
  const [machine, setMachine] = useState("");
  const [knownNames, setKnown] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const isMobile = useIsMobile();
  const isPrinting = dept === "PRINTING";
  const isLaminating = dept === "LAMINATING";
  const nameLabel = isLaminating ? "Accubind by? *" : "Your name *";

  useEffect(() => {
    apiFetch(`/api/operators/known?dept=${dept}`)
      .then((d) => setKnown(d.names || []))
      .catch(() => {});
  }, [dept]);

  function handleName(e) {
    setName(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()));
  }
  function handleUnder(e) {
    setUnder(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()));
  }

  function submit() {
    const finalName = name.trim().replace(/\b\w/g, (c) => c.toUpperCase());
    const finalUnder = underWhom
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
    if (!finalName) return;
    if (isPrinting && !finalUnder) return;
    if (isPrinting && !machine) return;
    onConfirm({
      operator_name: finalName,
      under_whom: finalUnder || undefined,
      machine: isPrinting ? machine : undefined,
    });
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9100,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 28,
          width: "100%",
          maxWidth: 400,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontSize: 13,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Before you start
        </div>

        <div>
          <label>{nameLabel}</label>
          {knownNames.length > 0 && !showNew ? (
            <select
              value={name}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setShowNew(true);
                  setName("");
                } else setName(e.target.value);
              }}
              style={{ margin: 0 }}
            >
              <option value="">-- Select your name --</option>
              {knownNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              <option value="__new__">+ Type a new name</option>
            </select>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={name}
                onChange={handleName}
                placeholder="Enter your name"
                autoFocus
                style={{ flex: 1 }}
              />
              {knownNames.length > 0 && (
                <button
                  onClick={() => {
                    setShowNew(false);
                    setName("");
                  }}
                  style={{
                    padding: "0 10px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                >
                  ← Back
                </button>
              )}
            </div>
          )}
        </div>

        {isPrinting && (
          <div>
            <label>Who is the Loader? *</label>
            <select
              value={underWhom}
              onChange={(e) => setUnder(e.target.value)}
              style={{ margin: 0 }}
            >
              <option value="">-- Select Loader --</option>
              <option value="Jeewan">Jeewan</option>
              <option value="Hirusha">Hirusha</option>
              <option value="Suresh">Suresh</option>
              <option value="sandeepa">Sandeepa</option>
              <option value="Boss">Boss</option>
            </select>
          </div>
        )}

        {/* ── NEW: Machine select ── */}
        {isPrinting && (
          <div>
            <label>Which machine? *</label>
            <select
              value={machine}
              onChange={(e) => setMachine(e.target.value)}
              style={{ margin: 0 }}
            >
              <option value="">-- Select machine --</option>
              {MACHINES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={submit}
            disabled={
              !name.trim() ||
              (isPrinting && !underWhom.trim()) ||
              (isPrinting && !machine)
            }
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Confirm &amp; Start
          </button>
          <button
            onClick={onCancel}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function LaminatingFinisherModal({ onConfirm, onCancel }) {
  const [name, setName] = useState("");
  const [knownNames, setKnown] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    apiFetch(`/api/operators/known?dept=LAMINATING&field=laminated_by`)
      .then((d) => setKnown(d.names || []))
      .catch(() => {});
  }, []);

  function handleName(e) {
    setName(e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()));
  }

  function submit() {
    const finalName = name.trim().replace(/\b\w/g, (c) => c.toUpperCase());
    if (!finalName) return;
    onConfirm({ laminated_by: finalName });
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9100,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 28,
          width: "100%",
          maxWidth: 400,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontSize: 13,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Before completing
        </div>
        <div
          style={{ fontSize: 16, fontWeight: 700, color: "var(--text-pri)" }}
        >
          Who is laminating this?
        </div>

        <div>
          <label>Laminated by *</label>
          {knownNames.length > 0 && !showNew ? (
            <select
              value={name}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setShowNew(true);
                  setName("");
                } else setName(e.target.value);
              }}
              style={{ margin: 0 }}
            >
              <option value="">-- Select name --</option>
              {knownNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              <option value="__new__">+ Type a new name</option>
            </select>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={name}
                onChange={handleName}
                placeholder="Enter name"
                autoFocus
                style={{ flex: 1 }}
              />
              {knownNames.length > 0 && (
                <button
                  onClick={() => {
                    setShowNew(false);
                    setName("");
                  }}
                  style={{
                    padding: "0 10px",
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                >
                  ← Back
                </button>
              )}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={submit}
            disabled={!name.trim()}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Confirm &amp; Complete
          </button>
          <button
            onClick={onCancel}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function BoxPouchModal({ job, onConfirm, onCancel }) {
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9100,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 28,
          width: "100%",
          maxWidth: 400,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontSize: 13,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Before completing
        </div>
        <div
          style={{ fontSize: 16, fontWeight: 700, color: "var(--text-pri)" }}
        >
          Is Box or Pouch complete?
        </div>
        <div style={{ fontSize: 13, color: "var(--text-sec)" }}>
          {job.job_no} - {job.customer}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            onClick={() => onConfirm("COMPLETE")}
            style={{
              padding: "12px 0",
              background: "var(--green)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Yes, Complete
          </button>
          <button
            onClick={() => onConfirm("NOT_NEEDED")}
            style={{
              padding: "12px 0",
              background: "var(--surface-sunken)",
              color: "var(--text-pri)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Box/Pouch Not Needed
          </button>
          <button
            onClick={() => onConfirm("PROCESSING")}
            style={{
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            Still Processing
          </button>
        </div>
        <button
          onClick={onCancel}
          style={{
            padding: "10px 0",
            background: "var(--red)",
            color: "var(--text-sec)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            fontWeight: 700,
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function BoxPouchEditModal({ job, onClose, onSaved, addToast }) {
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  async function set(status) {
    setSaving(true);
    try {
      await api.updateBoxPouch(job.id, status);
      addToast?.(`✓ Box/Pouch updated for #${job.job_no}`, "success");
      onSaved?.(status);
      onClose();
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9200,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 400,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 4,
            }}
          >
            Update Box / Pouch Status
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--amber)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 13, color: "var(--text-sec)" }}>
            {job.customer}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            disabled={saving}
            onClick={() => set("COMPLETE")}
            style={{
              padding: "11px 0",
              background: "var(--green)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {" "}
            Complete
          </button>
          <button
            disabled={saving}
            onClick={() => set("NOT_NEEDED")}
            style={{
              padding: "11px 0",
              background: "var(--surface-sunken)",
              color: "var(--text-pri)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {" "}
            Not Needed
          </button>
          <button
            disabled={saving}
            onClick={() => set("PROCESSING")}
            style={{
              padding: "11px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {" "}
            Still Processing
          </button>
        </div>
        <button
          onClick={onClose}
          style={{
            padding: "10px 0",
            background: "var(--red)",
            color: "var(--text-sec)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            fontWeight: 700,
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── Daily 5:00 PM Sri Lanka Damage-Reporting Reminder ────────────────
const DAMAGE_ALERT_DEPTS = [
  "PRINTING",
  "LAMINATING",
  "LASER_CUTTING",
  "BINDING",
];

const DAMAGE_ALERT_STORAGE_PREFIX = "ilab-damage-alert-shown:";

function getSriLankaDateTime() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })
    .formatToParts(new Date())
    .reduce((obj, part) => {
      if (part.type !== "literal") {
        obj[part.type] = part.value;
      }
      return obj;
    }, {});
}

function DamageTimeAlertModal() {
  const [show, setShow] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!DAMAGE_ALERT_DEPTS.includes(ROLE)) return;

    const storageKey = `${DAMAGE_ALERT_STORAGE_PREFIX}${ROLE}`;

    function checkDamageAlert() {
      const sl = getSriLankaDateTime();

      const todayKey = `${sl.year}-${sl.month}-${sl.day}`;
      const lastShown = localStorage.getItem(storageKey);

      const hour = Number(sl.hour);
      const minute = Number(sl.minute);

      // Sri Lanka time: exactly during 5:00 PM minute
      const isExactly5PM = hour === 17 && minute === 0;

      if (isExactly5PM && lastShown !== todayKey) {
        console.log("🚨 5:00 PM DAMAGE ALERT");

        // Save immediately so this browser/device
        // cannot trigger the alert again today.
        localStorage.setItem(storageKey, todayKey);

        setShow(true);
      }
    }

    checkDamageAlert();

    // Check every second so the 5:00 PM minute is not missed.
    const timer = setInterval(checkDamageAlert, 1000);

    return () => clearInterval(timer);
  }, []);

  function dismiss() {
    setShow(false);
  }

  if (!show) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,.75)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: 16,
      }}
    >
      <div
        style={{
          background: "var(--bg1)",
          border: "2px solid var(--red)",
          borderRadius: 14,
          padding: isMobile ? 22 : 30,
          width: "100%",
          maxWidth: 440,
          boxShadow: "0 12px 50px rgba(0,0,0,.6)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
          textAlign: "center",
        }}
      >
        {/* Title */}
        <div
          style={{
            fontSize: 11,
            color: "var(--red)",
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: ".12em",
          }}
        >
          Damage Reporting Time
        </div>

        {/* Sinhala Message */}
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: "var(--text-pri)",
            lineHeight: 1.6,
          }}
        >
          අද දින සිදුවූ <b style={{ color: "var(--amber)" }}>Damage</b> පිළිබඳ
          වාර්තා ඉදිරිපත් කිරීම සඳහා නියමිත වේලාව දැන් එළඹ ඇත.
          <br />
          කරුණාකර ඔබ විසින් සිදුවූ සියලුම හානි පිළිබඳව
          <br />
          ඔබගේ කළමනාකාරීවරයා වෙත වාර්තා කරන්න.
        </div>

        {/* English Message */}
        <div
          style={{
            fontSize: 13,
            color: "var(--text-sec)",
            lineHeight: 1.6,
            borderTop: "1px solid var(--border)",
            paddingTop: 12,
          }}
        >
          The designated time for reporting today's damages has now arrived.
          <br />
          Please report all damages that occurred today to your manager.
        </div>

        {/* Contact */}
        <div
          style={{
            background: "var(--bg3)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "12px 16px",
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".08em",
              marginBottom: 4,
            }}
          >
            Contact
          </div>

          <div
            style={{
              fontSize: 17,
              fontWeight: 800,
              color: "var(--amber)",
            }}
          >
            Mr. Suresh - 071 032 1032
          </div>
        </div>

        {/* OK Button */}
        <button
          onClick={dismiss}
          style={{
            padding: "13px 0",
            background: "var(--amber)",
            color: "#000",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
            marginTop: 4,
          }}
        >
          OK
        </button>
      </div>
    </div>
  );
}

function shiftYM(ym, delta) {
  let [y, m] = ym.split("-").map(Number);
  m += delta;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}
function ymLabel(ym) {
  return new Date(ym + "-01T00:00:00")
    .toLocaleDateString("en-GB", { month: "short", year: "numeric" })
    .toUpperCase();
}

function PaperShortageAlert({ addToast }) {
  const KEY = "ilab-shortage-seen";
  const [shortages, setShortages] = useState([]);
  const [show, setShow] = useState(false);
  const [queue, setQueue] = useState([]); // sizes waiting for the "add packet?" question
  const [busy, setBusy] = useState(false);
  const isMobile = useIsMobile();
  const sig = (s) => s.map((x) => `${x.size}:${x.need}`).join("|");

  const check = useCallback(
    () =>
      api
        .paperShortages()
        .then((d) => {
          const list = d.shortages || [];
          setShortages(list);
          const sg = sig(list);
          if (!sg) localStorage.removeItem(KEY);
          else if (localStorage.getItem(KEY) !== sg) setShow(true);
        })
        .catch(() => {}),
    [],
  );

  usePolling(check, 15000);

  // Step 1 → OK pressed: remember it, then ask about each short size
  function ok() {
    localStorage.setItem(KEY, sig(shortages));
    setShow(false);
    setQueue(shortages.map((s) => s.size));
  }

  const nextQuestion = () => setQueue((q) => q.slice(1));

  // Step 2 → Yes: add one packet
  async function addPacket(size) {
    setBusy(true);
    try {
      await api.addPaperPacket(size);
      addToast?.(`✓ New ${size} packet added (+100 sheets)`, "success");
      await check();
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setBusy(false);
      nextQuestion();
    }
  }

  const overlay = {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,.75)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 99999,
    padding: 16,
  };
  const box = {
    background: "var(--bg1)",
    border: "2px solid var(--red)",
    borderRadius: 14,
    padding: isMobile ? 22 : 30,
    width: "100%",
    maxWidth: 440,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  };

  // ── Step 2: "Do you want to add a 12x16 paper packet?" ──
  if (!show && queue.length > 0) {
    const size = queue[0];
    const info = shortages.find((s) => s.size === size);
    return (
      <div style={overlay}>
        <div style={{ ...box, border: "2px solid var(--amber)", textAlign: "center" }}>
          <div
            style={{
              fontSize: 11,
              color: "var(--amber)",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: ".12em",
            }}
          >
            Add Paper Packet
          </div>
          <div style={{ fontSize: 17, fontWeight: 800, color: "var(--text-pri)", lineHeight: 1.5 }}>
            Do you want to add a{" "}
            <span style={{ color: "var(--amber)" }}>{size}</span> paper packet?
          </div>
          <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
            +100 sheets
            {info ? ` · currently need ${info.need}, have ${info.have}` : ""}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => addPacket(size)}
              disabled={busy}
              style={{
                flex: 1,
                padding: "13px 0",
                background: busy ? "var(--bg3)" : "var(--green)",
                color: busy ? "var(--text-dim)" : "#000",
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 15,
              }}
            >
              {busy ? "Adding…" : "Yes, Add Packet"}
            </button>
            <button
              onClick={nextQuestion}
              disabled={busy}
              style={{
                padding: "13px 18px",
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontWeight: 700,
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Step 1: "Paper stock not enough" ──
  if (!show || shortages.length === 0) return null;

  return (
    <div style={overlay}>
      <div style={box}>
        <div
          style={{
            fontSize: 11,
            color: "var(--red)",
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: ".12em",
            textAlign: "center",
          }}
        >
          ⚠ Paper Stock Not Enough
        </div>
        {shortages.map((s) => (
          <div
            key={s.size}
            style={{
              background: "var(--bg2)",
              border: "1px solid var(--red)",
              borderRadius: 8,
              padding: "10px 14px",
            }}
          >
            <div style={{ fontWeight: 800, color: "var(--text-pri)" }}>
              Your {s.size} paper stock is not enough
              <span style={{ color: "var(--red)" }}>
                {" "}(need {s.need}, have {s.have})
              </span>
              .
            </div>
            <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>
              Waiting: {s.items.map((i) => `${i.job_no} (${i.sheets})`).join(", ")}
            </div>
          </div>
        ))}
        <div style={{ fontSize: 13, color: "var(--text-sec)", textAlign: "center" }}>
          Please fill the paper stock. Waiting deductions will be applied
          automatically.
        </div>
        <button
          onClick={ok}
          style={{
            padding: "13px 0",
            background: "var(--amber)",
            color: "#000",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
          }}
        >
          OK
        </button>
      </div>
    </div>
  );
}

function StationPage({ deptKey }) {
  const cfg = STATION_CFG[deptKey];
  const { toasts, add } = useToast();
  const [queue, setQueue] = useState([]);
  const [search, setSearch] = useState("");
  const [deptCompletedCount, setDeptCompletedCount] = useState(null);
  const [actingId, setActingId] = useState(null);
  const [reasonJob, setReasonJob] = useState(null);
  const [pendingCompleteJob, setPendingCompleteJob] = useState(null);
  const [identityPending, setIdentityPending] = useState(null);
  const [boxPouchPending, setBoxPouchPending] = useState(null);
  const [deptDailyCount, setDeptDailyCount] = useState(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [totalsOpen, setTotalsOpen] = useState(false);
  const [selMonth, setSelMonth] = useState(null); // null = current month, else "YYYY-MM"
  const [selMonthTotal, setSelMonthTotal] = useState(null);
  const curYM = slDateStr(new Date()).slice(0, 7);
  const [returnJob, setReturnJob] = useState(null);
  const [laminatingFinisherPending, setLaminatingFinisherPending] =
    useState(null);
  const isMobile = useIsMobile();

  const reload = useCallback(async () => {
    try {
      const [q, ds] = await Promise.all([api.queue(deptKey), api.deptStats()]);
      setIfChanged(setQueue)(q);
      setDeptCompletedCount((prev) => {
        const next = ds?.monthly?.[cfg.dept] ?? 0;
        return prev === next ? prev : next;
      });
      setDeptDailyCount((prev) => {
        const next = ds?.daily?.[cfg.dept] ?? 0;
        return prev === next ? prev : next;
      });
    } catch {}
  }, [deptKey]);

  usePolling(reload, POLL_INTERVAL_MS, true, deptKey);

  useEffect(() => {
    if (!selMonth) {
      setSelMonthTotal(null);
      return;
    }
    const [y, m] = selMonth.split("-").map(Number);
    setSelMonthTotal(null);
    api
      .deptMonthTotal(y, m)
      .then((r) => setSelMonthTotal(r?.[cfg?.dept] ?? 0))
      .catch(() => setSelMonthTotal(0));
  }, [selMonth, deptKey]);

  if (!cfg)
    return (
      <Shell title="UNKNOWN STATION">
        <div style={{ color: "var(--red)", padding: 20 }}>
          Unknown station: {deptKey}
        </div>
      </Shell>
    );

  async function act(job) {
    const a = cfg.getAction(job);
    if (!a) return;

    // ── Intercept START for PRINTING, LASER_CUTTING, and LAMINATING ──
    if (
      a.action === "start" &&
      (cfg.dept === "PRINTING" ||
        cfg.dept === "LASER_CUTTING" ||
        cfg.dept === "LAMINATING")
    ) {
      setIdentityPending(job);
      return;
    }

    // existing delay-reason guard unchanged
    if (a.action === "complete") {
      const activeLog = job.logs?.find(
        (l) => l.department === cfg.dept && !l.exited_at && l.is_delayed,
      );
      if (activeLog && !activeLog.delay_reason) {
        add(
          "⏱ This job is delayed - please fill in the delay reason before completing.",
          "error",
        );
        setPendingCompleteJob(job);
        setReasonJob(job);
        return;
      }
    }
    if (a.action === "complete" && cfg.dept === "LAMINATING") {
      setLaminatingFinisherPending(job);
      return;
    }

    // ── Intercept COMPLETE for BINDING - ask box/pouch status ──
    if (a.action === "complete" && cfg.dept === "BINDING") {
      setBoxPouchPending(job);
      return;
    }

    setActingId(job.id);
    try {
      await api.advance(job.id, cfg.dept, a.action);
      add(
        a.action === "start"
          ? `Job #${job.job_no} started at ${cfg.label}.`
          : `Job #${job.job_no} ✓ completed!`,
        "success",
      );
      await reload();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setActingId(null);
    }
  }

  async function handleIdentityConfirm({ operator_name, under_whom, machine }) {
    const job = identityPending;
    setIdentityPending(null);
    const a = cfg.getAction(job);
    setActingId(job.id);
    try {
      await api.advance(job.id, cfg.dept, a.action, {
        operator_name,
        under_whom,
        machine,
      });
      add(`Job #${job.job_no} started at ${cfg.label}.`, "success");
      await reload();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setActingId(null);
    }
  }

  async function handleBoxPouchConfirm(status) {
    const job = boxPouchPending;
    setBoxPouchPending(null);
    setActingId(job.id);
    try {
      await api.advance(job.id, cfg.dept, "complete", {
        box_pouch_status: status,
      });
      add(`Job #${job.job_no} ✓ completed!`, "success");
      await reload();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setActingId(null);
    }
  }

  async function handleLaminatingFinisherConfirm({ laminated_by }) {
    const job = laminatingFinisherPending;
    setLaminatingFinisherPending(null);
    setActingId(job.id);
    try {
      await api.advance(job.id, cfg.dept, "complete", { laminated_by });
      add(`Job #${job.job_no} ✓ completed!`, "success");
      await reload();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setActingId(null);
    }
  }

  // Called after delay reason is saved - if we were blocking a completion,
  // automatically proceed with it now.
  async function onReasonSaved() {
    await reload();
    if (pendingCompleteJob) {
      const refreshed = (await api.queue(deptKey)).find(
        (j) => j.id === pendingCompleteJob.id,
      );
      setPendingCompleteJob(null);
      if (refreshed) await act(refreshed);
    }
  }

  return (
    <>
      <Shell
        title={`${cfg.label} STATION`}
        accent={cfg.accent}
        topRightPrimary={
          deptKey === "printing" ? (
            <button
              onClick={() => navigate("/entry")}
              style={{
                padding: isMobile ? "6px 10px" : "8px 14px",
                background: "var(--amber)",
                color: "#000",
                border: "none",
                borderRadius: 6,
                fontWeight: 800,
                cursor: "pointer",
                fontSize: isMobile ? 11 : 13,
                display: "flex",
                alignItems: "center",
                gap: 5,
                whiteSpace: "nowrap",
              }}
            >
              <Plus size={14} /> {isMobile ? "Job Card" : "Create Job Card"}
            </button>
          ) : null
        }
        topRight={
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: isMobile ? 6 : 8,
              flexWrap: "wrap",
              width: isMobile ? "100%" : "auto",
              justifyContent: isMobile ? "flex-end" : "flex-start",
            }}
          >
            {/* Queue count - click to see the list of jobs */}
            <QueueJobsDropdown
              queue={queue}
              accent={cfg.accent}
              dept={cfg.dept}
              addToast={add}
            />

            {/* Daily Done — click to open the done panel */}
            <DeptCompletedDropdown
              deptKey={cfg.dept}
              accent={cfg.accent}
              addToast={add}
              showBreakdown={cfg.dept !== "LASER_CUTTING"}
              showDateFilter={cfg.dept === "LASER_CUTTING"}
              renderTrigger={({ open, toggle }) => (
                <div
                  onClick={toggle}
                  role="button"
                  title="Click to see Daily Done jobs"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: isMobile ? 6 : 8,
                    background: "#020015",
                    border: `1px solid ${open ? cfg.accent : "#1a1c3a"}`,
                    borderRadius: 8,
                    cursor: "pointer",
                    padding: isMobile ? "4px 10px" : "2px 10px 2px 8px",
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--fd)",
                      fontSize: isMobile ? 30 : 50,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: deptDailyCount > 0 ? "#4749c2" : "var(--text-dim)",
                    }}
                  >
                    {deptDailyCount ?? "-"}
                  </span>
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 1 }}
                  >
                    <span
                      style={{
                        fontSize: isMobile ? 10 : 12,
                        fontWeight: 800,
                        color: "#ffff",
                        textTransform: "uppercase",
                        letterSpacing: ".08em",
                        lineHeight: 1,
                        whiteSpace: "nowrap",
                      }}
                    >
                      Daily
                    </span>
                    <span
                      style={{
                        fontSize: isMobile ? 9 : 10,
                        fontWeight: 600,
                        color: "#4749c2",
                        textTransform: "uppercase",
                        letterSpacing: ".08em",
                        lineHeight: 1,
                        whiteSpace: "nowrap",
                      }}
                    >
                      Done
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    style={{
                      color: "#4749c2",
                      transition: "transform .2s ease",
                      transform: open ? "rotate(180deg)" : "rotate(0deg)",
                    }}
                  />
                </div>
              )}
            />

            {/* Completed count (24h / monthly) */}
            <div
              onClick={() => setMonthOpen((o) => !o)}
              title="Click to choose a month"
              style={{
                display: "flex",
                alignItems: "center",
                gap: isMobile ? 6 : 8,
                background: "#021b09",
                border: "1px solid #1a3a2e",
                borderRadius: 8,
                cursor: "pointer",
                padding: isMobile ? "4px 10px" : "2px 10px 2px 8px",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--fd)",
                  fontSize: isMobile ? 30 : 50,
                  fontWeight: 900,
                  lineHeight: 1,
                  color:
                    deptCompletedCount > 0 ? "var(--green)" : "var(--text-dim)",
                }}
              >
                {selMonth
                  ? (selMonthTotal ?? "…")
                  : (deptCompletedCount ?? "-")}
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span
                  style={{
                    fontSize: isMobile ? 10 : 12,
                    fontWeight: 800,
                    color: "#ffff",
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {selMonth ? ymLabel(selMonth) : "Monthly"}
                </span>
                <span
                  style={{
                    fontSize: isMobile ? 9 : 10,
                    fontWeight: 600,
                    color: "var(--success-text)",
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  Done
                </span>
              </div>
            </div>
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {cfg.dept === "PRINTING" && (
            <div>
              <button
                onClick={() => setTotalsOpen((o) => !o)}
                style={{
                  width: isMobile ? "100%" : "auto",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "10px 16px",
                  background: totalsOpen ? "var(--amber)" : "var(--bg3)",
                  color: totalsOpen ? "#000" : "var(--amber)",
                  border: "1px solid var(--amber)",
                  borderRadius: 8,
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                <Activity size={14} />
                {totalsOpen
                  ? "Hide Department Totals"
                  : "Show Department Totals"}
                <ChevronDown
                  size={14}
                  style={{
                    transition: "transform .2s ease",
                    transform: totalsOpen ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                />
              </button>

              {totalsOpen && (
                <div
                  className="si"
                  style={{
                    marginTop: 10,
                    background: "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <DeptTotalsPanel addToast={add} hideHeader />
                </div>
              )}
            </div>
          )}

          {monthOpen && (
            <div
              style={{
                background: "var(--bg2)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <button
                  onClick={() => setSelMonth(null)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    fontWeight: 700,
                    background:
                      selMonth === null ? "var(--amber)" : "var(--bg3)",
                    color: selMonth === null ? "#000" : "var(--text-sec)",
                  }}
                >
                  This Month
                </button>
                <button
                  onClick={() => setSelMonth(shiftYM(curYM, -1))}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    fontWeight: 700,
                    background:
                      selMonth === shiftYM(curYM, -1)
                        ? "var(--amber)"
                        : "var(--bg3)",
                    color:
                      selMonth === shiftYM(curYM, -1)
                        ? "#000"
                        : "var(--text-sec)",
                  }}
                >
                  Last Month
                </button>
                <input
                  type="month"
                  max={curYM}
                  value={selMonth ?? curYM}
                  onChange={(e) =>
                    setSelMonth(
                      !e.target.value || e.target.value === curYM
                        ? null
                        : e.target.value,
                    )
                  }
                  style={{
                    width: "auto",
                    margin: 0,
                    padding: "6px 10px",
                    borderRadius: 6,
                  }}
                />
                <button
                  onClick={() => setMonthOpen(false)}
                  style={{
                    marginLeft: "auto",
                    padding: "6px 12px",
                    borderRadius: 6,
                    background: "var(--bg3)",
                    color: "var(--text-sec)",
                    border: "1px solid var(--border)",
                  }}
                >
                  Close
                </button>
              </div>

              {cfg.dept === "PRINTING" && (
                <div>
                  <div
                    style={{
                      fontWeight: 800,
                      marginBottom: 8,
                      color: "var(--text-pri)",
                    }}
                  >
                    Printing Section - By Machine
                  </div>
                  <PrintingMachineBreakdownPanel hideHeader ym={selMonth} />
                </div>
              )}
            </div>
          )}
          <ReturnedToMePanel dept={cfg.dept} addToast={add} />
          <SearchBar value={search} onChange={setSearch} />

          {queue.filter((j) => matchesSearch(j, search)).length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: isMobile ? "40px 16px" : "60px 20px",
                color: "var(--text-dim)",
                fontFamily: "var(--fd)",
                fontSize: isMobile ? 15 : 20,
                letterSpacing: ".06em",
              }}
            >
              {search ? "NO MATCHING JOBS" : "✓ QUEUE CLEAR"}
            </div>
          ) : (
            queue
              .filter((j) => matchesSearch(j, search))
              .map((job) => {
                const a = cfg.getAction(job);

                // ── Determine if this job is blocked (delayed + no reason) ──
                const activeLog = job.logs?.find(
                  (l) =>
                    l.department === cfg.dept && !l.exited_at && l.is_delayed,
                );
                const isBlocked =
                  a?.action === "complete" &&
                  activeLog &&
                  !activeLog.delay_reason;

                return (
                  <div key={job.id}>
                    <JobCardFull
                      job={job}
                      actionLabel={
                        isBlocked ? "Fill Delay Reason to Complete" : a?.label
                      }
                      onAction={act}
                      acting={actingId === job.id}
                      actionBlocked={isBlocked}
                      onAddReason={setReasonJob}
                      reasonDept={cfg.dept}
                      onReturn={setReturnJob}
                      returnDept={
                        cfg.dept === "PRINTING" ? undefined : cfg.dept
                      }
                      addToast={add}
                    />
                  </div>
                );
              })
          )}
          <LivePanel />
        </div>
      </Shell>

      {identityPending && (
        <OperatorIdentityModal
          dept={cfg.dept}
          onConfirm={handleIdentityConfirm}
          onCancel={() => setIdentityPending(null)}
        />
      )}

      {boxPouchPending && (
        <BoxPouchModal
          job={boxPouchPending}
          onConfirm={handleBoxPouchConfirm}
          onCancel={() => setBoxPouchPending(null)}
        />
      )}

      {reasonJob && (
        <DelayReasonModal
          job={reasonJob}
          dept={cfg.dept}
          onClose={() => {
            setReasonJob(null);
            setPendingCompleteJob(null);
          }}
          // Use onReasonSaved instead of plain reload so auto-complete fires
          onSaved={onReasonSaved}
          addToast={add}
        />
      )}

      {laminatingFinisherPending && (
        <LaminatingFinisherModal
          onConfirm={handleLaminatingFinisherConfirm}
          onCancel={() => setLaminatingFinisherPending(null)}
        />
      )}
      {returnJob && (
        <ReturnAlbumModal
          job={returnJob}
          fromDept={cfg.dept}
          onClose={() => setReturnJob(null)}
          onDone={reload}
          addToast={add}
        />
      )}
      <DamageTimeAlertModal />
      {cfg.dept === "PRINTING" && !IS_SUPERVISOR && (
        <PaperShortageAlert addToast={add} />
      )}
      {!IS_SUPERVISOR && <ChatWidget myDept={cfg.dept} addToast={add} />}
      <ToastStack toasts={toasts} />
    </>
  );
}

const DAMAGE_ADMIN_DEPTS = [
  { value: "PRINTING", label: "Printing" },
  { value: "LAMINATING", label: "Laminating" },
  { value: "BINDING", label: "Binding" },
];

function AdminDamageEntryForm({ onCreated, addToast }) {
  const [dept, setDept] = useState("PRINTING");
  const [prices, setPrices] = useState([]);
  const [knownNames, setKnownNames] = useState([]);
  const [priceId, setPriceId] = useState("");
  const [jobNo, setJobNo] = useState("");
  const [customer, setCustomer] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [showNewName, setShowNewName] = useState(false);
  const [reason, setReason] = useState("");
  const [quantity, setQuantity] = useState("");
  const [otherItem, setOtherItem] = useState("");
  const [actualValue, setActualValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => slDateStr(new Date()));
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [showCal, setShowCal] = useState(false);

  useEffect(() => {
    api
      .paperPrices()
      .then(setPrices)
      .catch(() => {});
  }, []);
  useEffect(() => {
    api
      .knownDamageOperators(dept)
      .then((d) => setKnownNames(d.names || []))
      .catch(() => {});
  }, [dept]);
  useEffect(() => {
    api
      .damageDates(calYear, calMonth, dept)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [calYear, calMonth, dept]);

  const selectedPrice = prices.find((p) => p.id === Number(priceId));
  const isOthers = selectedPrice?.size === "OTHER";
  const qtyNum = Number(quantity) || 0;
  const actualValueNum = Number(actualValue) || 0;
  const previewTotal = isOthers
    ? actualValueNum
    : selectedPrice
      ? selectedPrice.unit_price * qtyNum
      : 0;
  const isToday = selectedDate === slDateStr(new Date());

  useEffect(() => {
    if (isOthers) {
      setQuantity("");
    } else {
      setOtherItem("");
      setActualValue("");
    }
  }, [priceId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (!priceId || !operatorName.trim() || !reason.trim()) return;
    if (isOthers) {
      if (!otherItem.trim() || actualValueNum <= 0) {
        addToast("Enter item description and a value greater than 0.", "error");
        return;
      }
    } else if (qtyNum <= 0) return;

    setSaving(true);
    try {
      await api.createDamage({
        department: dept,
        paper_price_id: Number(priceId),
        job_no: jobNo.trim(),
        customer: customer.trim(),
        operator_name: operatorName.trim(),
        reason: reason.trim(),
        quantity: isOthers ? 1 : qtyNum,
        other_item: isOthers ? otherItem.trim() : undefined,
        actual_value: isOthers ? actualValueNum : undefined,
        date: selectedDate,
      });
      addToast(
        `✓ Backfilled damage entry for ${new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}.`,
        "success",
      );
      setPriceId("");
      setJobNo("");
      setCustomer("");
      setReason("");
      setQuantity("");
      setOtherItem("");
      setActualValue("");
      onCreated?.({ date: selectedDate, department: dept });
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div
        style={{
          background: "var(--warn-bg)",
          border: "1px solid var(--warn-border)",
          borderRadius: 6,
          padding: "8px 12px",
          fontSize: 12,
          color: "var(--warn-text)",
        }}
      >
        ⚠ Admin-only use this to record a damage that was missed on the day it
        happened.
      </div>

      <div className="r-grid-2">
        <div>
          <label>Department *</label>
          <select
            value={dept}
            onChange={(e) => {
              setDept(e.target.value);
              setPriceId("");
              setOperatorName("");
            }}
          >
            {DAMAGE_ADMIN_DEPTS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Date *</label>
          <button
            type="button"
            onClick={() => setShowCal((p) => !p)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "9px 12px",
              background: "var(--bg3)",
              color: "var(--text-pri)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 14,
            }}
          >
            <Calendar size={14} />
            {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
            {isToday && (
              <span
                style={{
                  fontSize: 10,
                  color: "var(--green)",
                  marginLeft: "auto",
                }}
              >
                TODAY
              </span>
            )}
          </button>
        </div>
      </div>

      {showCal && (
        <EntryCalendar
          year={calYear}
          month={calMonth}
          onYearMonth={(y, m) => {
            setCalYear(y);
            setCalMonth(m);
          }}
          dotDays={dotDays}
          selectedDate={selectedDate}
          onSelect={setSelectedDate}
          onAfterSelect={() => setShowCal(false)}
          accent="var(--red)"
        />
      )}

      <div className="r-grid-2">
        <div>
          <label>
            Job No{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <input
            value={jobNo}
            onChange={(e) => setJobNo(e.target.value)}
            placeholder="JOB-0001"
          />
        </div>
        <div>
          <label>
            Photographer / Studio{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <input
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Studio name"
          />
        </div>
      </div>

      <div className="r-grid-2">
        <div>
          <label>Item Type *</label>
          <select value={priceId} onChange={(e) => setPriceId(e.target.value)}>
            <option value="">-- Select item --</option>
            {prices
              .filter((p) => p.size !== "OTHER")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} (Rs. {p.unit_price})
                </option>
              ))}
            {prices
              .filter((p) => p.size === "OTHER")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  ⚠ Others (Non-paper item)
                </option>
              ))}
          </select>
        </div>
        {!isOthers && (
          <div>
            <label>Quantity *</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 2"
            />
          </div>
        )}
      </div>

      {isOthers && (
        <div className="r-grid-2">
          <div>
            <label>Item / Description *</label>
            <input
              value={otherItem}
              onChange={(e) => setOtherItem(e.target.value)}
              placeholder="e.g. Rexine sheet, Glue bottle…"
            />
          </div>
          <div>
            <label>Actual Value (Rs.) *</label>
            <input
              type="number"
              min="0"
              value={actualValue}
              onChange={(e) => setActualValue(e.target.value)}
              placeholder="e.g. 500"
            />
          </div>
        </div>
      )}

      <div>
        <label>Damaged By *</label>
        {knownNames.length > 0 && !showNewName ? (
          <select
            value={knownNames.includes(operatorName) ? operatorName : ""}
            onChange={(e) => {
              if (e.target.value === "__new__") {
                setShowNewName(true);
                setOperatorName("");
              } else setOperatorName(e.target.value);
            }}
          >
            <option value="">-- Select name --</option>
            {knownNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="__new__">+ Type a new name</option>
          </select>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={operatorName}
              onChange={(e) =>
                setOperatorName(
                  e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                )
              }
              placeholder="Enter name"
              style={{ flex: 1 }}
            />
            {knownNames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowNewName(false);
                  setOperatorName("");
                }}
                style={{
                  padding: "0 10px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                ← Back
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <label>Reason *</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Paper jam, color mismatch…"
          rows={2}
        />
      </div>

      {previewTotal > 0 && (
        <div
          style={{
            background: "#807a7a",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: "var(--text-pri)",
              textTransform: "uppercase",
              letterSpacing: ".06em",
              fontWeight: 700,
            }}
          >
            {isOthers ? "Damage Value" : "Estimated Value"}
          </span>
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 18,
              fontWeight: 900,
              color: "var(--text-pri)",
            }}
          >
            Rs. {previewTotal}
          </span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        style={{
          padding: "13px 0",
          background: saving ? "var(--bg3)" : "var(--red)",
          color: saving ? "var(--text-dim)" : "#fff",
          borderRadius: 8,
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        {saving
          ? "Saving…"
          : `⚠ Backfill for ${new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}`}
      </button>
    </form>
  );
}

// ── Damage tracking ────────────────────────────────────────────────────────────
const DAMAGE_DEPT_LABELS = {
  PRINTING: "Printing",
  LAMINATING: "Laminating",
  BINDING: "Binding",
};
const DAMAGE_DEPT_COLORS = {
  PRINTING: "var(--blue)",
  LAMINATING: "var(--cyan)",
  BINDING: "var(--green)",
};

function DamageEntryForm({ dept, onCreated, addToast }) {
  const [prices, setPrices] = useState([]);
  const [knownNames, setKnownNames] = useState([]);
  const [priceId, setPriceId] = useState("");
  const [jobNo, setJobNo] = useState("");
  const [customer, setCustomer] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [showNewName, setShowNewName] = useState(false);
  const [reason, setReason] = useState("");
  const [quantity, setQuantity] = useState("");
  const [otherItem, setOtherItem] = useState("");
  const [actualValue, setActualValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .paperPrices()
      .then(setPrices)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!dept) return;
    api
      .knownDamageOperators(dept)
      .then((d) => setKnownNames(d.names || []))
      .catch(() => {});
  }, [dept]);

  const selectedPrice = prices.find((p) => p.id === Number(priceId));
  const isOthers = selectedPrice?.size === "OTHER";

  const qtyNum = Number(quantity) || 0;
  const actualValueNum = Number(actualValue) || 0;

  // ── THE FIX: never fall back to selectedPrice.unit_price when isOthers ──
  const previewTotal = isOthers
    ? actualValueNum
    : selectedPrice
      ? selectedPrice.unit_price * qtyNum
      : 0;

  // Reset the "other side" fields whenever the size selection changes,
  // so stale values from a previous selection can't leak into the total.
  useEffect(() => {
    if (isOthers) {
      setQuantity("");
    } else {
      setOtherItem("");
      setActualValue("");
    }
  }, [priceId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (!priceId || !operatorName.trim() || !reason.trim()) return;
    if (isOthers) {
      if (!otherItem.trim() || actualValueNum <= 0) {
        addToast("Enter item description and a value greater than 0.", "error");
        return;
      }
    } else {
      if (qtyNum <= 0) return;
    }
    setSaving(true);
    try {
      await api.createDamage({
        department: dept,
        paper_price_id: Number(priceId),
        job_no: jobNo.trim(),
        customer: customer.trim(),
        operator_name: operatorName.trim(),
        reason: reason.trim(),
        quantity: isOthers ? 1 : qtyNum,
        other_item: isOthers ? otherItem.trim() : undefined,
        actual_value: isOthers ? actualValueNum : undefined,
      });
      addToast(`✓ Damage entry recorded.`, "success");
      setPriceId("");
      setJobNo("");
      setCustomer("");
      setReason("");
      setQuantity("");
      setOtherItem("");
      setActualValue("");
      onCreated();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="r-grid-2">
        <div>
          <label>
            Job No{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <input
            value={jobNo}
            onChange={(e) => setJobNo(e.target.value)}
            placeholder="JOB-0001"
          />
        </div>
        <div>
          <label>
            Photographer / Studio{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <input
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Studio name"
          />
        </div>
      </div>

      <div className="r-grid-2">
        <div>
          <label>Item Type *</label>
          <select value={priceId} onChange={(e) => setPriceId(e.target.value)}>
            <option value="">-- Select item --</option>
            {prices
              .filter((p) => p.size !== "OTHER")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} (Rs. {p.unit_price})
                </option>
              ))}
            {prices
              .filter((p) => p.size === "OTHER")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  ⚠ Others (Non-paper item)
                </option>
              ))}
          </select>
        </div>
        {!isOthers && (
          <div>
            <label>Quantity *</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 2"
            />
          </div>
        )}
      </div>

      {isOthers && (
        <div className="r-grid-2">
          <div>
            <label>Item / Description *</label>
            <input
              value={otherItem}
              onChange={(e) => setOtherItem(e.target.value)}
              placeholder="e.g. Rexine sheet, Glue bottle…"
            />
          </div>
          <div>
            <label>Actual Value (Rs.) *</label>
            <input
              type="number"
              min="0"
              value={actualValue}
              onChange={(e) => setActualValue(e.target.value)}
              placeholder="e.g. 500"
              autoFocus
            />
          </div>
        </div>
      )}

      <div>
        <label>Damaged By *</label>
        {knownNames.length > 0 && !showNewName ? (
          <select
            value={knownNames.includes(operatorName) ? operatorName : ""}
            onChange={(e) => {
              if (e.target.value === "__new__") {
                setShowNewName(true);
                setOperatorName("");
              } else setOperatorName(e.target.value);
            }}
          >
            <option value="">-- Select name --</option>
            {knownNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="__new__">+ Type a new name</option>
          </select>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={operatorName}
              onChange={(e) =>
                setOperatorName(
                  e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                )
              }
              placeholder="Enter name"
              style={{ flex: 1 }}
            />
            {knownNames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowNewName(false);
                  setOperatorName("");
                }}
                style={{
                  padding: "0 10px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                ← Back
              </button>
            )}
          </div>
        )}
      </div>

      <div>
        <label>Reason *</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Paper jam, color mismatch…"
          rows={2}
        />
      </div>

      {previewTotal > 0 && (
        <div
          style={{
            background: "#807a7a",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: "var(--text-pri)",
              textTransform: "uppercase",
              letterSpacing: ".06em",
              fontWeight: 700,
            }}
          >
            {isOthers ? "Damage Value" : "Estimated Value"}
          </span>
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 18,
              fontWeight: 900,
              color: "var(--text-pri)",
            }}
          >
            Rs. {previewTotal}
          </span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        style={{
          padding: "13px 0",
          background: saving ? "var(--bg3)" : "var(--red)",
          color: saving ? "var(--text-dim)" : "#fff",
          borderRadius: 8,
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        {saving ? "Saving…" : "⚠ Record Damage"}
      </button>
    </form>
  );
}

function DamageEditModal({ entry, onClose, onSaved, addToast }) {
  const [prices, setPrices] = useState([]);
  const [priceId, setPriceId] = useState(entry.paper_price_id);
  const [jobNo, setJobNo] = useState(entry.job_no || "");
  const [customer, setCustomer] = useState(entry.customer || "");
  const [operatorName, setOperatorName] = useState(entry.operator_name);
  const [reason, setReason] = useState(entry.reason);
  const [quantity, setQuantity] = useState(entry.quantity);
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    api
      .paperPrices()
      .then(setPrices)
      .catch(() => {});
  }, []);

  async function save() {
    setSaving(true);
    try {
      await api.updateDamage(entry.id, {
        paper_price_id: Number(priceId),
        job_no: jobNo.trim(), // ADD
        customer: customer.trim(),
        operator_name: operatorName.trim(),
        reason: reason.trim(),
        quantity: Number(quantity),
      });
      addToast("✓ Damage entry updated.", "success");
      onSaved();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9200,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 420,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Edit Damage Entry
        </div>

        {/* ── ADD ── */}
        <div>
          <label>Job No</label>
          <input
            value={jobNo}
            onChange={(e) => setJobNo(e.target.value)}
            placeholder="JOB-0001"
          />
        </div>
        <div>
          <label>Photographer / Studio</label>
          <input
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Studio name"
          />
        </div>

        <div>
          <label>Paper Size</label>
          <select value={priceId} onChange={(e) => setPriceId(e.target.value)}>
            {prices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} (Rs. {p.unit_price})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Quantity</label>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </div>
        <div>
          <label>Damaged By</label>
          <input
            value={operatorName}
            onChange={(e) => setOperatorName(e.target.value)}
          />
        </div>
        <div>
          <label>Reason</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
          />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving ? "Saving…" : "✓ Save Changes"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function DamageEntryCard({ entry, onChanged, addToast }) {
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  function createdMs() {
    const s = entry.created_at;
    return new Date(s.endsWith("Z") ? s : s + "Z").getTime();
  }
  const WINDOW_MS = 24 * 3600 * 1000;
  const remaining = WINDOW_MS - (now - createdMs());
  const withinWindow = remaining > 0;
  const canEdit = (withinWindow || IS_ADMIN) && !IS_SUPERVISOR;

  async function del() {
    if (
      !window.confirm(
        `Delete this damage entry (${entry.paper_label} × ${entry.quantity})?`,
      )
    )
      return;
    try {
      await api.deleteDamage(entry.id);
      addToast("Damage entry deleted.", "info");
      onChanged();
    } catch (err) {
      addToast(err.message, "error");
    }
  }

  function fmtRemaining() {
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    return `${h}h ${m}m left to edit`;
  }

  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 10,
        }}
      >
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontFamily: "var(--fm)",
                fontSize: 15,
                fontWeight: 800,
                color: "var(--amber)",
              }}
            >
              {entry.paper_label}
            </span>
            <span
              style={{
                fontSize: 15,
                color: "var(--text-pri)",
                fontweight: 900,
              }}
            >
              × {entry.quantity}
            </span>
            <span
              style={{
                fontSize: 12,
                padding: "2px 7px",
                borderRadius: 4,
                background: DAMAGE_DEPT_COLORS[entry.department] + "22",
                color: DAMAGE_DEPT_COLORS[entry.department],
                border: `1px solid ${DAMAGE_DEPT_COLORS[entry.department]}55`,
                fontWeight: 700,
                textTransform: "uppercase",
              }}
            >
              {DAMAGE_DEPT_LABELS[entry.department] || entry.department}
            </span>
          </div>
          <div style={{ fontSize: 13, color: "var(--text-pri)", marginTop: 4 }}>
            {entry.reason}
          </div>

          {(entry.job_no || entry.customer) && (
            <div
              style={{
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                marginTop: 5,
              }}
            >
              {entry.job_no && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 4,
                    background: "var(--info-bg)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--amber)",
                  }}
                >
                  {entry.job_no}
                </span>
              )}
              {entry.customer && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "2px 7px",
                    borderRadius: 4,
                    background: "var(--info-bg)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-pri)",
                  }}
                >
                  {entry.customer}
                </span>
              )}
            </div>
          )}
          <div
            style={{
              fontSize: 12,
              color: "var(--text-pri)",
              marginTop: 3,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            👤 {entry.operator_name}
            <span>-</span>
            {new Date(
              entry.created_at.endsWith("Z")
                ? entry.created_at
                : entry.created_at + "Z",
            ).toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            style={{
              fontFamily: "var(--fm)",
              fontSize: 17,
              fontWeight: 900,
              color: "var(--red)",
            }}
          >
            Rs. {entry.total_value}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-pri)" }}>
            @ Rs.{entry.unit_price_snapshot}
          </div>
        </div>
      </div>

      {canEdit && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginTop: 4,
            paddingTop: 8,
            borderTop: "1px dashed var(--border)",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color:
                IS_ADMIN && !withinWindow ? "var(--red)" : "var(--text-pri)",
              fontWeight: IS_ADMIN && !withinWindow ? 700 : 400,
            }}
          >
            {withinWindow ? fmtRemaining() : "Admin - editable anytime"}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={() => setEditing(true)}
              style={{
                padding: "5px 12px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--bg3)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
              }}
            >
              <Pen size={12} />
            </button>
            <button
              onClick={del}
              style={{
                padding: "5px 12px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--danger-bg)",
                color: "var(--red)",
                border: "1px solid var(--red)",
              }}
            >
              <Trash size={12} />
            </button>
          </div>
        </div>
      )}

      {editing && (
        <DamageEditModal
          entry={entry}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
          addToast={addToast}
        />
      )}
    </div>
  );
}

function PaperPricesModal({ onClose, addToast }) {
  const [prices, setPrices] = useState([]);
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState({});
  const isMobile = useIsMobile();

  const reload = useCallback(() => {
    api
      .paperPrices()
      .then(setPrices)
      .catch(() => {});
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  async function save(id) {
    const val = Number(edits[id]);
    if (!val || val < 0) {
      addToast("Enter a valid price.", "error");
      return;
    }
    setSaving((s) => ({ ...s, [id]: true }));
    try {
      await api.updatePaperPrice(id, val);
      addToast("✓ Price updated.", "success");
      reload();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving((s) => ({ ...s, [id]: false }));
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9400,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 22,
          width: "100%",
          maxWidth: 480,
          maxHeight: isMobile ? "92dvh" : "88vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
              }}
            >
              Admin
            </div>
            <div
              style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}
            >
              Paper Price List
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "8px 12px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {prices.map((p) => (
            <div
              key={p.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "var(--bg2)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "10px 12px",
              }}
            >
              <div
                style={{
                  flex: 1,
                  fontSize: 13,
                  fontWeight: 700,
                  color: "var(--text-pri)",
                }}
              >
                {p.label}
              </div>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                Rs.
              </span>
              <input
                type="number"
                defaultValue={p.unit_price}
                onChange={(e) =>
                  setEdits((ed) => ({ ...ed, [p.id]: e.target.value }))
                }
                style={{ width: 80, margin: 0, textAlign: "right" }}
              />
              <button
                onClick={() => save(p.id)}
                disabled={saving[p.id]}
                style={{
                  padding: "8px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  borderRadius: 6,
                  background: "var(--amber)",
                  color: "#000",
                }}
              >
                {saving[p.id] ? "…" : "Save"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DamagesPage({ deptKey }) {
  const { toasts, add } = useToast();
  const isAdminView = !deptKey;
  const dept = deptKey ? deptKey.toUpperCase() : "";
  const [filterDept, setFilterDept] = useState("");
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [showPrices, setShowPrices] = useState(false);
  const isMobile = useIsMobile();
  const [selectedDate, setSelectedDate] = useState(() => slDateStr(new Date()));
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [showCal, setShowCal] = useState(!isMobile);

  const activeDept = isAdminView ? filterDept : dept;
  const invalidDept = !isAdminView && !DAMAGE_DEPTS.includes(dept);

  const reload = useCallback(async () => {
    if (invalidDept) return;
    try {
      const d = await api.damages(activeDept || undefined, page, selectedDate);
      setIfChanged(setData)(d);
    } catch (err) {
      add(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [activeDept, page, selectedDate, invalidDept]);

  useEffect(() => {
    api
      .damageDates(calYear, calMonth, activeDept || undefined)
      .then(setDotDays)
      .catch(() => {});
  }, [calYear, calMonth, activeDept]);

  useEffect(() => {
    setPage(1);
  }, [selectedDate, activeDept]);

 usePolling(reload, POLL_INTERVAL_MS, true, `${activeDept}|${page}|${selectedDate}`);

  const accent = isAdminView
    ? "var(--red)"
    : DAMAGE_DEPT_COLORS[dept] || "var(--red)";

  if (invalidDept) {
    return (
      <Shell title="DAMAGES" accent="var(--red)">
        <div
          style={{
            textAlign: "center",
            padding: "60px 0",
            color: "var(--text-dim)",
          }}
        >
          Damage tracking is not available for this department.
        </div>
      </Shell>
    );
  }

  return (
    <>
      <Shell
        title={
          isAdminView
            ? "PAPER DAMAGE OVERVIEW"
            : `${DAMAGE_DEPT_LABELS[dept]} DAMAGES`
        }
        accent={accent}
        topRight={
          IS_ADMIN && (
            <button
              onClick={() => setShowPrices(true)}
              style={{
                padding: isMobile ? "6px 10px" : "8px 14px",
                background: "var(--bg3)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
                borderRadius: 6,
                fontWeight: 700,
                fontSize: isMobile ? 12 : 14,
              }}
            >
              {isMobile ? "Prices" : "Manage Paper Prices"}
            </button>
          )
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {!isAdminView && !IS_SUPERVISOR && (
            <Sec title="Record New Damage" accent={accent}>
              <DamageEntryForm
                dept={dept}
                onCreated={() => {
                  setPage(1);
                  reload();
                }}
                addToast={add}
              />
            </Sec>
          )}

          {isAdminView && IS_ADMIN && (
            <Sec title="Backfill Damage (Admin)" accent="var(--red)">
              <AdminDamageEntryForm
                onCreated={({ date, department }) => {
                  setSelectedDate(date);
                  setFilterDept(department);
                  setPage(1);
                }}
                addToast={add}
              />
            </Sec>
          )}

          {isAdminView && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {["", "PRINTING", "LAMINATING", "BINDING"].map((d) => (
                <button
                  key={d || "ALL"}
                  onClick={() => {
                    setFilterDept(d);
                    setPage(1);
                  }}
                  style={{
                    padding: "7px 16px",
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 6,
                    background:
                      filterDept === d ? "var(--amber)" : "var(--bg2)",
                    color: filterDept === d ? "#000" : "var(--text-sec)",
                    border: `1px solid ${filterDept === d ? "var(--amber)" : "var(--border)"}`,
                  }}
                >
                  {d ? DAMAGE_DEPT_LABELS[d] : "All Departments"}
                </button>
              ))}
            </div>
          )}

          <div
            className="r-history-layout"
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "220px 1fr",
              gap: 16,
              alignItems: "start",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {isMobile && (
                <button
                  onClick={() => setShowCal((p) => !p)}
                  style={{
                    padding: "8px 12px",
                    background: showCal ? accent : "var(--bg3)",
                    color: showCal ? "#000" : "var(--text-sec)",
                    border: `1px solid ${accent}`,
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    justifyContent: "center",
                  }}
                >
                  <Calendar size={14} /> {selectedDate}
                </button>
              )}
              {showCal && (
                <EntryCalendar
                  year={calYear}
                  month={calMonth}
                  onYearMonth={(y, m) => {
                    setCalYear(y);
                    setCalMonth(m);
                  }}
                  dotDays={dotDays}
                  selectedDate={selectedDate}
                  onSelect={setSelectedDate}
                  onAfterSelect={() => {
                    if (isMobile) setShowCal(false);
                  }}
                  accent={accent}
                />
              )}
              {data && (
                <div
                  style={{
                    background: "var(--bg2)",
                    border: `1px solid ${accent}33`,
                    borderTop: `3px solid ${accent}`,
                    borderRadius: 8,
                    padding: "12px 14px",
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: "var(--text-dim)",
                      textTransform: "uppercase",
                      letterSpacing: ".08em",
                      marginBottom: 6,
                    }}
                  >
                    {selectedDate} Total
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--fm)",
                      fontSize: 22,
                      fontWeight: 900,
                      color: accent,
                    }}
                  >
                    Rs. {data.day_total_value ?? 0}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                    {data.day_total_quantity ?? 0} sheets · {data.total} entries
                  </div>
                </div>
              )}
            </div>

            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: ".1em",
                  textTransform: "uppercase",
                  color: "var(--text-pri)",
                  marginBottom: 10,
                }}
              >
                Entries - {selectedDate}
              </div>
              {loading && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "30px 0",
                    color: "var(--text-pri)",
                  }}
                >
                  LOADING…
                </div>
              )}
              {!loading && data?.entries?.length === 0 && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "30px 0",
                    color: "var(--text-pri)",
                  }}
                >
                  No damage entries on this day.
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {data?.entries?.map((e) => (
                  <DamageEntryCard
                    key={e.id}
                    entry={e}
                    onChanged={reload}
                    addToast={add}
                  />
                ))}
              </div>
              {data && data.pages > 1 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    style={{
                      padding: "7px 14px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    ◀ Prev
                  </button>
                  <span
                    style={{
                      fontSize: 13,
                      color: "var(--text-dim)",
                      fontFamily: "var(--fm)",
                    }}
                  >
                    {page} / {data.pages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                    disabled={page === data.pages}
                    style={{
                      padding: "7px 14px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    Next ▶
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </Shell>
      {showPrices && (
        <PaperPricesModal onClose={() => setShowPrices(false)} addToast={add} />
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}

// ── Paper Stock tracking ─────────────────────────────────────────────────────
function PaperStockCards({ stock }) {
  const isMobile = useIsMobile();
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
        gap: 10,
      }}
    >
      {stock.map((s) => {
        const low = s.balance <= LOW_STOCK_THRESHOLD;
        return (
          <div
            key={s.size}
            className={low ? "blink" : ""}
            style={{
              background: low ? "var(--danger-bg)" : "var(--bg2)",
              border: `1px solid ${low ? "var(--red)" : "var(--border)"}`,
              borderTop: `3px solid ${low ? "var(--red)" : "var(--blue)"}`,
              borderRadius: 8,
              padding: "14px 12px",
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 13,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".06em",
                marginBottom: 6,
                fontWeight: 700,
              }}
            >
              {s.size}
            </div>
            <div
              style={{
                fontFamily: "var(--fd)",
                fontSize: isMobile ? 28 : 34,
                fontWeight: 900,
                color: low ? "var(--red)" : "var(--text-pri)",
                minWidth: "1.6em",
                display: "inline-block",
              }}
            >
              {s.balance}
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-dim)",
                marginTop: 2,
                fontWeight: 600,
              }}
            >
              sheets left
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-dim)",
                fontWeight: 700,
              }}
            >
              {fmtPackets(s.balance)} packets
            </div>
          </div>
        );
      })}
    </div>
  );
}


function ResetPaperStockModal({ onClose, onDone, addToast }) {
  const [confirmText, setConfirmText] = useState("");
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  const canConfirm = confirmText.trim().toUpperCase() === "RESET";

  async function doReset() {
    if (!canConfirm) return;
    setSaving(true);
    try {
      await api.resetAllPaperStock();
      addToast("✓ All paper stock reset to 0.", "success");
      onDone?.();
      onClose();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9500,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--red)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 420,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--red)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
              marginBottom: 6,
            }}
          >
            ⚠ Admin - Reset Paper Stock
          </div>
          <div style={{ fontSize: 15, color: "var(--text-pri)", lineHeight: 1.6 }}>
            This will set the balance of <b>every paper size</b> (9x13, 10x16,
            12x16, 13x16, 13x19) to <b>0 sheets</b>.
          </div>
          <div
            style={{
              fontSize: 12,
              color: "var(--text-dim)",
              marginTop: 8,
            }}
          >
            Usage history and packet logs are NOT deleted - only the current
            "sheets left" count resets. This cannot be undone.
          </div>
        </div>

        <div>
          <label>
            Type <b style={{ color: "var(--red)" }}>RESET</b> to confirm
          </label>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RESET"
            autoFocus
          />
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={doReset}
            disabled={!canConfirm || saving}
            style={{
              flex: 1,
              padding: "12px 0",
              background: canConfirm ? "var(--red)" : "var(--bg3)",
              color: canConfirm ? "#fff" : "var(--text-dim)",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving ? "Resetting…" : "✕ Reset All to 0"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function AddPacketControl({ onAdded, addToast }) {
  const [size, setSize] = useState(PAPER_SIZES[0]);
  const [saving, setSaving] = useState(false);
  const [lastAdded, setLastAdded] = useState(null); // { logId, size, addedAtMs }
  const [now, setNow] = useState(Date.now());
  const UNDO_WINDOW_MS = 5 * 60 * 1000;

  useEffect(() => {
    if (!lastAdded) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [lastAdded]);

  useEffect(() => {
    if (lastAdded && now - lastAdded.addedAtMs >= UNDO_WINDOW_MS) {
      setLastAdded(null);
    }
  }, [now, lastAdded]);

  async function add() {
    setSaving(true);
    try {
      const res = await api.addPaperPacket(size);
      addToast(`✓ New ${size} packet added (+100 sheets)`, "success");
      setLastAdded({ logId: res.log_id, size, addedAtMs: Date.now() });
      onAdded();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function undo() {
    if (!lastAdded) return;
    setSaving(true);
    try {
      await api.undoPaperPacket(lastAdded.logId);
      addToast(`↺ Undone - ${lastAdded.size} packet removed.`, "info");
      setLastAdded(null);
      onAdded();
    } catch (err) {
      addToast(err.message, "error");
      setLastAdded(null); // likely expired server-side, hide the button
    } finally {
      setSaving(false);
    }
  }

  const remainingMs = lastAdded
    ? Math.max(0, UNDO_WINDOW_MS - (now - lastAdded.addedAtMs))
    : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "flex-end",
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: 1, minWidth: 160 }}>
          <label>Paper Size</label>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            {PAPER_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={add}
          disabled={saving}
          style={{
            padding: "11px 20px",
            background: saving ? "var(--bg3)" : "var(--blue)",
            color: saving ? "var(--text-dim)" : "#fff",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 14,
          }}
        >
          {saving ? "Adding…" : "+ Add New Packet (100)"}
        </button>
      </div>

      {lastAdded && remainingSec > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            background: "var(--warn-bg)",
            border: "1px solid var(--warn-border)",
            borderRadius: 8,
            padding: "10px 14px",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 12, color: "var(--warn-text)" }}>
            Added {lastAdded.size} packet (+100 sheets) - {remainingSec}s left
            to undo
          </span>
          <button
            onClick={undo}
            disabled={saving}
            style={{
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 6,
              background: "var(--red)",
              color: "#fff",
            }}
          >
            ↺ Undo
          </button>
        </div>
      )}
    </div>
  );
}

function PaperUsageForm({ onCreated, addToast }) {
  const [jobNo, setJobNo] = useState("");
  const [knownNames, setKnownNames] = useState([]);
  const [operatorName, setOperatorName] = useState("");
  const [showNewName, setShowNewName] = useState(false);
  const [paperSize, setPaperSize] = useState(PAPER_SIZES[0]);
  const [okPages, setOkPages] = useState("");
  const [printDamage, setPrintDamage] = useState("");
  const [accuRp, setAccuRp] = useState("");
  const [bindRp, setBindRp] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .knownPaperOperators()
      .then((d) => setKnownNames(d.names || []))
      .catch(() => {});
  }, []);

  const total =
    (Number(okPages) || 0) +
    (Number(printDamage) || 0) +
    (Number(accuRp) || 0) +
    (Number(bindRp) || 0);

  async function submit(e) {
    e.preventDefault();
    if (!jobNo.trim() || !operatorName.trim() || total <= 0) return;
    setSaving(true);
    try {
      await api.createPaperUsage({
        job_no: jobNo.trim(),
        operator_name: operatorName.trim(),
        paper_size: paperSize,
        ok_pages: Number(okPages) || 0,
        print_damage: Number(printDamage) || 0,
        accu_rp: Number(accuRp) || 0,
        bind_rp: Number(bindRp) || 0,
      });
      addToast(`✓ Recorded ${total} sheets used for #${jobNo}`, "success");
      setJobNo("");
      setOkPages("");
      setPrintDamage("");
      setAccuRp("");
      setBindRp("");
      onCreated();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="r-grid-2">
        <div>
          <label>Job No *</label>
          <input
            value={jobNo}
            onChange={(e) => setJobNo(e.target.value)}
            placeholder="JOB-0001"
          />
        </div>
        <div>
          <label>Paper Size *</label>
          <select
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value)}
          >
            {PAPER_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label>Operator *</label>
        {knownNames.length > 0 && !showNewName ? (
          <select
            value={knownNames.includes(operatorName) ? operatorName : ""}
            onChange={(e) => {
              if (e.target.value === "__new__") {
                setShowNewName(true);
                setOperatorName("");
              } else setOperatorName(e.target.value);
            }}
          >
            <option value="">-- Select name --</option>
            {knownNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="__new__">+ Type a new name</option>
          </select>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={operatorName}
              onChange={(e) =>
                setOperatorName(
                  e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                )
              }
              placeholder="Enter name"
              style={{ flex: 1 }}
            />
            {knownNames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowNewName(false);
                  setOperatorName("");
                }}
                style={{
                  padding: "0 10px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 12,
                }}
              >
                ← Back
              </button>
            )}
          </div>
        )}
      </div>

      <div className="r-grid-4">
        <div>
          <label>OK Pages</label>
          <input
            type="number"
            min="0"
            value={okPages}
            onChange={(e) => setOkPages(e.target.value)}
            placeholder="0"
          />
        </div>
        <div>
          <label>Print Damage</label>
          <input
            type="number"
            min="0"
            value={printDamage}
            onChange={(e) => setPrintDamage(e.target.value)}
            placeholder="0"
          />
        </div>
        <div>
          <label>Accu RP</label>
          <input
            type="number"
            min="0"
            value={accuRp}
            onChange={(e) => setAccuRp(e.target.value)}
            placeholder="0"
          />
        </div>
        <div>
          <label>Bind RP</label>
          <input
            type="number"
            min="0"
            value={bindRp}
            onChange={(e) => setBindRp(e.target.value)}
            placeholder="0"
          />
        </div>
      </div>

      {total > 0 && (
        <div
          style={{
            background: "var(--info-bg)",
            border: "1px solid var(--blue)",
            borderRadius: 6,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 12,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".06em",
            }}
          >
            Total Sheets Used
          </span>
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 18,
              fontWeight: 900,
              color: "var(--blue)",
            }}
          >
            {total}
          </span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        style={{
          padding: "13px 0",
          background: saving ? "var(--bg3)" : "var(--blue)",
          color: saving ? "var(--text-dim)" : "#fff",
          borderRadius: 8,
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        {saving ? "Saving…" : "✓ Record Usage"}
      </button>
    </form>
  );
}

function PaperUsageEditModal({ entry, onClose, onSaved, addToast }) {
  const [jobNo, setJobNo] = useState(entry.job_no);
  const [operatorName, setOperatorName] = useState(entry.operator_name);
  const [paperSize, setPaperSize] = useState(entry.paper_size);
  const [okPages, setOkPages] = useState(entry.ok_pages);
  const [printDamage, setPrintDamage] = useState(entry.print_damage);
  const [accuRp, setAccuRp] = useState(entry.accu_rp);
  const [bindRp, setBindRp] = useState(entry.bind_rp);
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();

  async function save() {
    setSaving(true);
    try {
      await api.updatePaperUsage(entry.id, {
        job_no: jobNo.trim(),
        operator_name: operatorName.trim(),
        paper_size: paperSize,
        ok_pages: Number(okPages) || 0,
        print_damage: Number(printDamage) || 0,
        accu_rp: Number(accuRp) || 0,
        bind_rp: Number(bindRp) || 0,
      });
      addToast("✓ Entry updated.", "success");
      onSaved();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9200,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 440,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "var(--text-dim)",
            textTransform: "uppercase",
            letterSpacing: ".1em",
          }}
        >
          Edit Paper Usage
        </div>
        <div className="r-grid-2">
          <div>
            <label>Job No</label>
            <input value={jobNo} onChange={(e) => setJobNo(e.target.value)} />
          </div>
          <div>
            <label>Paper Size</label>
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value)}
            >
              {PAPER_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label>Operator</label>
          <input
            value={operatorName}
            onChange={(e) => setOperatorName(e.target.value)}
          />
        </div>
        <div className="r-grid-4">
          <div>
            <label>OK</label>
            <input
              type="number"
              min="0"
              value={okPages}
              onChange={(e) => setOkPages(e.target.value)}
            />
          </div>
          <div>
            <label>Print Dmg</label>
            <input
              type="number"
              min="0"
              value={printDamage}
              onChange={(e) => setPrintDamage(e.target.value)}
            />
          </div>
          <div>
            <label>Accu RP</label>
            <input
              type="number"
              min="0"
              value={accuRp}
              onChange={(e) => setAccuRp(e.target.value)}
            />
          </div>
          <div>
            <label>Bind RP</label>
            <input
              type="number"
              min="0"
              value={bindRp}
              onChange={(e) => setBindRp(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving ? "Saving…" : "✓ Save Changes"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function PaperUsageCard({ entry, onChanged, addToast }) {
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  function createdMs() {
    const s = entry.created_at;
    return new Date(s.endsWith("Z") ? s : s + "Z").getTime();
  }
  const WINDOW_MS = 24 * 3600 * 1000;
  const remaining = WINDOW_MS - (now - createdMs());
  const withinWindow = remaining > 0 && !IS_SUPERVISOR;

  async function del() {
    if (!window.confirm(`Delete this usage entry for #${entry.job_no}?`))
      return;
    try {
      await api.deletePaperUsage(entry.id);
      addToast("Entry deleted.", "info");
      onChanged();
    } catch (err) {
      addToast(err.message, "error");
    }
  }

  function fmtRemaining() {
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    return `${h}h ${m}m left to edit`;
  }

  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 10,
        }}
      >
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontFamily: "var(--fm)",
                fontSize: 15,
                fontWeight: 800,
                color: "var(--amber)",
              }}
            >
              {entry.job_no}
            </span>
            <span
              style={{
                fontSize: 11,
                padding: "2px 7px",
                borderRadius: 4,
                background: "var(--blue)22",
                color: "var(--blue)",
                border: "1px solid var(--blue)55",
                fontWeight: 700,
              }}
            >
              {entry.paper_size}
            </span>
            {entry.source && (
              <span
                style={{
                  fontSize: 10,
                  padding: "2px 7px",
                  borderRadius: 4,
                  fontWeight: 800,
                  background: "var(--info-bg)",
                  color: "var(--cyan)",
                  border: "1px solid var(--cyan)",
                }}
              >
                AUTO · {entry.source === "AUTO_JOB" ? "Printed job" : "Damage"}
              </span>
            )}
          </div>
          <div
            style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}
          >
            {entry.ok_pages > 0 && (
              <Chip label="OK" value={entry.ok_pages} accent="#22c55e" />
            )}
            {entry.print_damage > 0 && (
              <Chip
                label="Print Dmg"
                value={entry.print_damage}
                accent="#e53e3e"
              />
            )}
            {entry.accu_rp > 0 && (
              <Chip label="Accu RP" value={entry.accu_rp} accent="#06b6d4" />
            )}
            {entry.bind_rp > 0 && (
              <Chip label="Bind RP" value={entry.bind_rp} accent="#a855f7" />
            )}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            style={{
              fontFamily: "var(--fm)",
              fontSize: 18,
              fontWeight: 900,
              color: "var(--text-pri)",
            }}
          >
            {entry.total_used}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
            sheets used
          </div>
        </div>
      </div>
      {withinWindow && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginTop: 4,
            paddingTop: 8,
            borderTop: "1px dashed var(--border)",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
            {fmtRemaining()}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={() => setEditing(true)}
              style={{
                padding: "5px 12px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--bg3)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
              }}
            >
              <Pen size={12} />
            </button>
            <button
              onClick={del}
              style={{
                padding: "5px 12px",
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 5,
                background: "var(--danger-bg)",
                color: "var(--red)",
                border: "1px solid var(--red)",
              }}
            >
              <Trash size={12} />
            </button>
          </div>
        </div>
      )}
      {editing && (
        <PaperUsageEditModal
          entry={entry}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
          addToast={addToast}
        />
      )}
    </div>
  );
}

function PapersPage() {
  const { toasts, add } = useToast();
  const isMobile = useIsMobile();
  const [stock, setStock] = useState([]);
  const [shortages, setShortages] = useState([]);
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => slDateStr(new Date()));
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [showCal, setShowCal] = useState(!isMobile);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

    const reloadStock = useCallback(() => {
      api
        .paperStock()
        .then(setIfChanged(setStock))
        .catch(() => {});
      api
        .paperShortages()
        .then((d) => setIfChanged(setShortages)(d.shortages || []))
        .catch(() => {});
    }, []);

  const reloadUsage = useCallback(async () => {
    try {
      const d = await api.paperUsage(debouncedSearch, page, selectedDate);
      setIfChanged(setData)(d);
    } catch (err) {
      add(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, selectedDate]);

  useEffect(() => {
    api
      .paperUsageDates(calYear, calMonth)
      .then(setDotDays)
      .catch(() => {});
  }, [calYear, calMonth]);

  useEffect(() => {
    setPage(1);
  }, [selectedDate]);

  usePolling(reloadStock);
    usePolling(
      reloadUsage,
      POLL_INTERVAL_MS,
      true,
      `${debouncedSearch}|${page}|${selectedDate}`,
    );

  function reloadAll() {
    reloadStock();
    reloadUsage();
  }

  return (
    <>
      <Shell title="PAPER STOCK" accent="var(--blue)">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {ROLE === "PRINTING" &&
            shortages.map((s) => (
              <div
                key={s.size}
                className="blink"
                style={{
                  background: "var(--danger-bg)",
                  border: "1px solid var(--red)",
                  borderRadius: 8,
                  padding: "10px 14px",
                  color: "var(--red)",
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                ⚠ {s.size}: need {s.need}, have {s.have}. Add a packet and the
                waiting deductions ({s.items.length}) will apply automatically.
              </div>
            ))}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <PaperStockCards stock={stock} />
            </div>
            {IS_ADMIN && (
              <button
                onClick={() => setShowReset(true)}
                style={{
                  padding: "9px 16px",
                  background: "var(--danger-bg)",
                  color: "var(--red)",
                  border: "1px solid var(--red)",
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: 13,
                  whiteSpace: "nowrap",
                }}
              >
                Reset All to 0
              </button>
            )}
          </div>

          {!IS_SUPERVISOR && (
            <>
              <Sec title="Add New Packet" accent="var(--blue)">
                <AddPacketControl onAdded={reloadAll} addToast={add} />
              </Sec>

              <Sec title="Record Paper Usage" accent="var(--blue)">
                <PaperUsageForm onCreated={reloadAll} addToast={add} />
              </Sec>
            </>
          )}

          <Sec title="Daily / Monthly Usage by Paper Size" accent="var(--blue)">
            <PaperUsageBreakdownPanel hideHeader />
          </Sec>

          <div
            className="r-history-layout"
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "220px 1fr",
              gap: 16,
              alignItems: "start",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {isMobile && (
                <button
                  onClick={() => setShowCal((p) => !p)}
                  style={{
                    padding: "8px 12px",
                    background: showCal ? "var(--blue)" : "var(--bg3)",
                    color: showCal ? "#000" : "var(--text-sec)",
                    border: "1px solid var(--blue)",
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    justifyContent: "center",
                  }}
                >
                  <Calendar size={14} /> {selectedDate}
                </button>
              )}
              {showCal && (
                <EntryCalendar
                  year={calYear}
                  month={calMonth}
                  onYearMonth={(y, m) => {
                    setCalYear(y);
                    setCalMonth(m);
                  }}
                  dotDays={dotDays}
                  selectedDate={selectedDate}
                  onSelect={setSelectedDate}
                  onAfterSelect={() => {
                    if (isMobile) setShowCal(false);
                  }}
                  accent="var(--blue)"
                />
              )}
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search Job No / Operator…"
              />
              {data && (
                <div
                  style={{
                    background: "var(--bg2)",
                    border: "1px solid var(--blue)33",
                    borderTop: "3px solid var(--blue)",
                    borderRadius: 8,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: "var(--text-dim)",
                      textTransform: "uppercase",
                      letterSpacing: ".08em",
                    }}
                  >
                    {selectedDate} Total
                  </div>

                  {/* one row per paper size */}
                  {PAPER_SIZES.filter(
                    (s) => (data.day_by_size?.[s] || 0) > 0,
                  ).map((s) => {
                    const n = data.day_by_size[s];
                    return (
                      <div
                        key={s}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: 8,
                          background: "var(--surface-sunken)",
                          border: "1px solid var(--border)",
                          borderLeft: "3px solid var(--blue)",
                          borderRadius: 6,
                          padding: "6px 10px",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 800,
                            color: "var(--blue)",
                            fontFamily: "var(--fm)",
                          }}
                        >
                          {s}
                        </span>
                        <span style={{ textAlign: "right" }}>
                          <span
                            style={{
                              fontSize: 15,
                              fontWeight: 900,
                              color: "var(--text-pri)",
                              fontFamily: "var(--fm)",
                            }}
                          >
                            {n}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              color: "var(--text-dim)",
                              display: "block",
                            }}
                          >
                            {fmtPacketsLong(n)}
                          </span>
                        </span>
                      </div>
                    );
                  })}

                  {Object.keys(data.day_by_size || {}).length === 0 && (
                    <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                      No usage.
                    </div>
                  )}

                  {/* overall total */}
                  <div
                    style={{
                      borderTop: "1px dashed var(--border)",
                      paddingTop: 8,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--text-dim)",
                        textTransform: "uppercase",
                      }}
                    >
                      All sizes
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--fm)",
                        fontSize: 20,
                        fontWeight: 900,
                        color: "var(--blue)",
                      }}
                    >
                      {data.day_total_used ?? 0}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                    {fmtPacketsLong(data.day_total_used ?? 0)} · {data.total}{" "}
                    entries
                  </div>
                </div>
              )}
            </div>

            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: ".1em",
                  textTransform: "uppercase",
                  color: "var(--text-pri)",
                  marginBottom: 10,
                }}
              >
                Usage - {selectedDate}
              </div>
              {loading && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "30px 0",
                    color: "var(--text-dim)",
                  }}
                >
                  LOADING…
                </div>
              )}
              {!loading && data?.entries?.length === 0 && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "30px 0",
                    color: "var(--text-dim)",
                  }}
                >
                  No usage entries on this day.
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {data?.entries?.map((e) => (
                  <PaperUsageCard
                    key={e.id}
                    entry={e}
                    onChanged={reloadAll}
                    addToast={add}
                  />
                ))}
              </div>
              {data && data.pages > 1 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    style={{
                      padding: "7px 14px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    ◀ Prev
                  </button>
                  <span
                    style={{
                      fontSize: 13,
                      color: "var(--text-dim)",
                      fontFamily: "var(--fm)",
                    }}
                  >
                    {page} / {data.pages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                    disabled={page === data.pages}
                    style={{
                      padding: "7px 14px",
                      background: "var(--bg2)",
                      color: "var(--text-sec)",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    Next ▶
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </Shell>
      {showReset && (
        <ResetPaperStockModal
          onClose={() => setShowReset(false)}
          onDone={reloadAll}
          addToast={add}
        />
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}

const DEPT_FIX_LABELS = {
  PRINTING: "Printing",
  LAMINATING: "Laminating",
  LASER_CUTTING: "Laser Cutting",
  BINDING: "Binding",
};
const DEPT_FIX_COLORS = {
  PRINTING: "var(--blue)",
  LAMINATING: "var(--cyan)",
  LASER_CUTTING: "var(--purple)",
  BINDING: "var(--green)",
};

function DateFixRow({
  label,
  accent,
  currentDateSl,
  disabled,
  disabledReason,
  onFix,
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap",
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderLeft: `4px solid ${accent}`,
        borderRadius: 8,
        padding: "12px 14px",
      }}
    >
      <div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: accent,
            textTransform: "uppercase",
            letterSpacing: ".06em",
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: 15,
            fontWeight: 700,
            color: "var(--text-pri)",
            marginTop: 3,
            fontFamily: "var(--fm)",
          }}
        >
          {currentDateSl || "-"}
        </div>
        {disabled && (
          <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 2 }}>
            {disabledReason}
          </div>
        )}
      </div>
      <button
        onClick={onFix}
        disabled={disabled}
        style={{
          padding: "8px 16px",
          fontSize: 12,
          fontWeight: 700,
          borderRadius: 6,
          background: disabled ? "var(--bg3)" : "var(--amber)",
          color: disabled ? "var(--text-dim)" : "#000",
        }}
      >
        ✏ Fix Date
      </button>
    </div>
  );
}

function FixDateModal({ title, currentDateSl, onSave, onClose }) {
  const [date, setDate] = useState(currentDateSl || "");
  const [saving, setSaving] = useState(false);
  const isMobile = useIsMobile();
  async function save() {
    if (!date) return;
    setSaving(true);
    try {
      await onSave(date);
      onClose();
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9300,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 380,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              color: "var(--text-dim)",
              textTransform: "uppercase",
              letterSpacing: ".1em",
            }}
          >
            Fix Date
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "var(--amber)" }}>
            {title}
          </div>
        </div>
        <div>
          <label>Correct calendar date (Sri Lanka)</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
          Time-of-day stays the same - only the date moves. Duration &amp; delay
          status won't change.
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={save}
            disabled={saving || !date}
            style={{
              flex: 1,
              padding: "12px 0",
              background: "var(--amber)",
              color: "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            {saving ? "Saving…" : "✓ Save"}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: "12px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function AdminDateFixPage() {
  const { toasts, add } = useToast();

  if (!IS_ADMIN) {
    return (
      <Shell title="ACCESS DENIED" accent="var(--red)">
        <div
          style={{
            textAlign: "center",
            padding: "60px 0",
            color: "var(--red)",
          }}
        >
          This page is admin-only.
        </div>
      </Shell>
    );
  }

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [job, setJob] = useState(null); // selected job (basic)
  const [timeline, setTimeline] = useState(null); // full timeline
  const [fixTarget, setFixTarget] = useState(null); // { key, label, dateSl }
  const [loading, setLoading] = useState(false);

  async function search() {
    if (!query.trim()) return;
    try {
      const d = await api.adminSearchJob(query.trim());
      setResults(d.jobs || []);
    } catch (err) {
      add(err.message, "error");
    }
  }

  async function pick(j) {
    setJob(j);
    setResults([]);
    setQuery("");
    setLoading(true);
    try {
      setTimeline(await api.adminJobTimeline(j.id));
    } catch (err) {
      add(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function reloadTimeline() {
    if (!job) return;
    try {
      setTimeline(await api.adminJobTimeline(job.id));
    } catch {}
  }

  async function applyFix(newDate) {
    try {
      await api.adminFixDate(job.id, fixTarget.key, newDate);
      add(`✓ ${fixTarget.label} date updated to ${newDate}`, "success");
      await reloadTimeline();
    } catch (err) {
      add(err.message, "error");
      throw err;
    }
  }

  return (
    <>
      <Shell title="ADMIN - FIX DATES" accent="var(--red)">
        <div
          style={{
            maxWidth: 640,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <Sec title="Find Job" accent="var(--red)">
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && search()}
                placeholder="Job No / Customer / Couple…"
                style={{ flex: 1, margin: 0 }}
              />
              <button
                onClick={search}
                style={{
                  padding: "0 18px",
                  background: "var(--amber)",
                  color: "#000",
                  borderRadius: 8,
                  fontWeight: 800,
                }}
              >
                Search
              </button>
            </div>
            {results.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => pick(r)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "9px 12px",
                      background: "var(--bg2)",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      textAlign: "left",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--fm)",
                        color: "var(--amber)",
                        fontWeight: 800,
                      }}
                    >
                      {r.job_no}
                    </span>
                    <span style={{ color: "var(--text-sec)" }}>
                      {r.customer}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Sec>

          {loading && (
            <div
              style={{
                textAlign: "center",
                padding: 20,
                color: "var(--text-dim)",
              }}
            >
              LOADING…
            </div>
          )}

          {timeline && (
            <Sec title={`Timeline - ${timeline.job_no}`} accent="var(--amber)">
              <div
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <DateFixRow
                  label="Entry"
                  accent="var(--amber)"
                  currentDateSl={timeline.created_date_sl}
                  onFix={() =>
                    setFixTarget({
                      key: "ENTRY",
                      label: "Entry",
                      dateSl: timeline.created_date_sl,
                    })
                  }
                />
                {["PRINTING", "LASER_CUTTING", "LAMINATING", "BINDING"].map(
                  (dk) => {
                    const log = [...timeline.logs]
                      .reverse()
                      .find((l) => l.department === dk);
                    const done = log && log.exited_at;
                    return (
                      <DateFixRow
                        key={dk}
                        label={DEPT_FIX_LABELS[dk]}
                        accent={DEPT_FIX_COLORS[dk]}
                        currentDateSl={done ? log.exited_date_sl : null}
                        disabled={!done}
                        disabledReason={
                          !log
                            ? "Not started yet"
                            : "Still in progress / not completed"
                        }
                        onFix={() =>
                          setFixTarget({
                            key: dk,
                            label: DEPT_FIX_LABELS[dk],
                            dateSl: log.exited_date_sl,
                          })
                        }
                      />
                    );
                  },
                )}
                {timeline.is_fully_completed && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-dim)",
                      marginTop: 4,
                    }}
                  >
                    Job fully completed on{" "}
                    <b style={{ color: "var(--green)" }}>
                      {timeline.completed_date_sl}
                    </b>{" "}
                    - this follows the Binding date automatically.
                  </div>
                )}
              </div>
            </Sec>
          )}
        </div>
      </Shell>

      {fixTarget && (
        <FixDateModal
          title={fixTarget.label}
          currentDateSl={fixTarget.dateSl}
          onSave={(date) => applyFix(date)}
          onClose={() => setFixTarget(null)}
        />
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}

function AdminFixJobCardPage() {
  const { toasts, add } = useToast();

  if (!IS_ADMIN) {
    return (
      <Shell title="ACCESS DENIED" accent="var(--red)">
        <div
          style={{
            textAlign: "center",
            padding: "60px 0",
            color: "var(--red)",
          }}
        >
          This page is admin-only.
        </div>
      </Shell>
    );
  }

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [laserEnabled, setLaserEnabled] = useState(false);

  const emptyForm = {
    job_no: "",
    customer: "",
    couple_name: "",
    order_no: "",
    dele_date: "",
    priority: "NORMAL",
    delivery_type: "PRONTO",
    special_note: "",
    print_size: "",
    print_pages: "",
    laser_cover_type: "",
    laminate_type: "",
    bind_rexing_no: "",
    box_type: "",
    payment_by: "",
    album_type: "NORMAL",
  };
  const [form, setForm] = useState(emptyForm);

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  // ── The key fix: whenever `job` changes, re-sync the form from it ──
  useEffect(() => {
    if (!job) {
      setForm(emptyForm);
      setLaserEnabled(false);
      return;
    }
    setForm({
      job_no: job.job_no || "",
      customer: job.customer || "",
      couple_name: job.couple_name || "",
      order_no: job.order_no || "",
      dele_date: job.dele_date ? job.dele_date.slice(0, 10) : "",
      priority: job.priority || "NORMAL",
      delivery_type: job.delivery_type || "PRONTO",
      special_note: job.special_note || "",
      print_size: job.print_size || "",
      print_pages: job.print_pages || "",
      laser_cover_type: job.laser_cover_type || "",
      laminate_type: job.laminate_type || "",
      bind_rexing_no: job.bind_rexing_no || "",
      box_type: job.box_type || "",
      payment_by: job.payment_by || "",
      album_type: job.album_type || "NORMAL",
    });
    setLaserEnabled(!!job.laser_cover_type);
  }, [job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search() {
    if (!query.trim()) return;
    try {
      const d = await api.adminSearchJob(query.trim());
      setResults(d.jobs || []);
    } catch (err) {
      add(err.message, "error");
    }
  }

  async function pick(j) {
    setResults([]);
    setQuery("");
    setLoading(true);
    try {
      const full = await api.getJob(j.id);
      setJob(full);
    } catch (err) {
      add(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    if (!job) return;
    if (!form.job_no.trim() || !form.customer.trim() || !form.dele_date) {
      add("Job No, Customer, and Delivery Date are required.", "error");
      return;
    }
    setSaving(true);
    try {
      const updated = await api.adminFullEditJob(job.id, {
        job_no: form.job_no.trim(),
        customer: form.customer.trim(),
        couple_name: form.couple_name,
        order_no: form.order_no,
        dele_date: new Date(form.dele_date).toISOString(),
        priority: form.priority,
        delivery_type: form.delivery_type,
        special_note: form.special_note,
        print_size: form.print_size,
        print_pages: form.print_pages,
        laser_cover_type: laserEnabled ? form.laser_cover_type : "",
        laminate_type: form.laminate_type,
        bind_rexing_no: form.bind_rexing_no,
        box_type: form.box_type,
        payment_by: form.payment_by,
        album_type: form.album_type,
      });
      add(`✓ Job #${updated.job_no} updated.`, "success");
      setJob(updated); // form re-syncs via useEffect since job object changed
    } catch (err) {
      add(err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    try {
      await api.adminFullDeleteJob(job.id);
      add(`Deleted #${job.job_no}`, "info");
      setJob(null);
      setConfirmDelete(false);
    } catch (err) {
      add(err.message, "error");
    }
  }

  return (
    <>
      <Shell title="ADMIN - FIX JOB CARD" accent="var(--red)">
        <div
          style={{
            maxWidth: 900,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <Sec title="Find Job" accent="var(--red)">
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && search()}
                placeholder="Job No / Customer / Couple…"
                style={{ flex: 1, margin: 0 }}
              />
              <button
                onClick={search}
                style={{
                  padding: "0 18px",
                  background: "var(--amber)",
                  color: "#000",
                  borderRadius: 8,
                  fontWeight: 800,
                }}
              >
                Search
              </button>
            </div>
            {results.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => pick(r)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "9px 12px",
                      background: "var(--bg2)",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      textAlign: "left",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--fm)",
                        color: "var(--amber)",
                        fontWeight: 800,
                      }}
                    >
                      {r.job_no}
                    </span>
                    <span style={{ color: "var(--text-sec)" }}>
                      {r.customer}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Sec>

          {loading && (
            <div
              style={{
                textAlign: "center",
                padding: 20,
                color: "var(--text-dim)",
              }}
            >
              LOADING…
            </div>
          )}

          {job && !loading && (
            <>
              <div
                style={{
                  background: "var(--warn-bg)",
                  border: "1px solid var(--warn-border)",
                  borderRadius: 6,
                  padding: "10px 14px",
                  fontSize: 12,
                  color: "var(--warn-text)",
                }}
              >
                ⚠ Admin override - Job ID <b>{job.id}</b> - this bypasses the
                normal edit window and production lock. Changes here don't touch
                stage status/logs - use the station pages for that.
              </div>

              <form
                onSubmit={save}
                autoComplete="off"
                style={{ display: "flex", flexDirection: "column", gap: 14 }}
              >
                <Sec title="Job Header" accent="var(--amber)">
                  <div className="r-grid-3" style={{ marginBottom: 14 }}>
                    <div>
                      <label>Job No *</label>
                      <input
                        value={form.job_no}
                        onChange={(e) => setField("job_no", e.target.value)}
                      />
                    </div>
                    <div>
                      <label>Photographer / Studio *</label>
                      <input
                        value={form.customer}
                        onChange={(e) => setField("customer", e.target.value)}
                      />
                    </div>
                    <div>
                      <label>Couple Name</label>
                      <input
                        value={form.couple_name}
                        onChange={(e) =>
                          setField("couple_name", e.target.value)
                        }
                      />
                    </div>
                  </div>
                  <div className="r-grid-3">
                    <div>
                      <label>Order No</label>
                      <input
                        value={form.order_no}
                        onChange={(e) => setField("order_no", e.target.value)}
                      />
                    </div>
                    <div>
                      <label>Delivery Date *</label>
                      <input
                        type="date"
                        value={form.dele_date}
                        onChange={(e) => setField("dele_date", e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label>Priority</label>
                      <select
                        value={form.priority}
                        onChange={(e) => setField("priority", e.target.value)}
                      >
                        <option value="NORMAL">NORMAL</option>
                        <option value="URGENT">URGENT</option>
                      </select>
                    </div>
                  </div>
                </Sec>

                <div className="r-grid-entry">
                  <Sec title="1 – Printing" accent="var(--blue)">
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div>
                        <label>Print Size</label>
                        <input
                          value={form.print_size}
                          onChange={(e) =>
                            setField("print_size", e.target.value)
                          }
                          placeholder="12×30"
                        />
                      </div>
                      <div>
                        <label>Number of Pages</label>
                        <input
                          value={form.print_pages}
                          onChange={(e) =>
                            setField("print_pages", e.target.value)
                          }
                          placeholder="40"
                        />
                      </div>
                    </div>
                  </Sec>

                  <Sec title="2 – Laser Cutting" accent="var(--purple)">
                    <div style={{ marginBottom: 12 }}>
                      <label>Laser Cutting Required?</label>
                      <select
                        value={laserEnabled ? "YES" : "NO"}
                        onChange={(e) => {
                          const enabled = e.target.value === "YES";
                          setLaserEnabled(enabled);
                          if (!enabled) setField("laser_cover_type", "");
                        }}
                      >
                        <option value="NO">No</option>
                        <option value="YES">Yes</option>
                      </select>
                    </div>
                    <div style={{ display: laserEnabled ? "block" : "none" }}>
                      <label>Cover Type / Description</label>
                      <input
                        value={form.laser_cover_type}
                        onChange={(e) =>
                          setField("laser_cover_type", e.target.value)
                        }
                        placeholder="Wood / Acrylic"
                      />
                    </div>
                  </Sec>

                  <Sec title="3 – Laminating" accent="var(--cyan)">
                    <div>
                      <label>Laminate Type</label>
                      <input
                        value={form.laminate_type}
                        onChange={(e) =>
                          setField("laminate_type", e.target.value)
                        }
                        placeholder="Silky / Gloss / Matt"
                      />
                    </div>
                  </Sec>

                  <Sec title="4 – Binding" accent="var(--green)">
                    <div>
                      <label>Rexing No / Type</label>
                      <input
                        value={form.bind_rexing_no}
                        onChange={(e) =>
                          setField("bind_rexing_no", e.target.value)
                        }
                        placeholder="SF10"
                      />
                    </div>
                  </Sec>

                  <Sec title="5 – Box" accent="#f59e0b">
                    <div>
                      <label>Box Type</label>
                      <input
                        value={form.box_type}
                        onChange={(e) => setField("box_type", e.target.value)}
                        placeholder="SF10 - 12x24"
                      />
                    </div>
                  </Sec>

                  <Sec title="Delivery Type" accent="#ff009d">
                    <div>
                      <label>Delivery Type</label>
                      <select
                        value={form.delivery_type}
                        onChange={(e) =>
                          setField("delivery_type", e.target.value)
                        }
                      >
                        <option value="PRONTO">PRONTO</option>
                        <option value="CUSTOMER">CUSTOMER</option>
                        <option value="PICKME">PICKME</option>
                        <option value="BUS">BUS</option>
                      </select>
                    </div>
                  </Sec>
                </div>

                <Sec title="Special Instructions">
                  <div>
                    <label>Notes for all departments</label>
                    <textarea
                      value={form.special_note}
                      onChange={(e) => setField("special_note", e.target.value)}
                      placeholder="Any special instructions…"
                    />
                  </div>
                </Sec>

                <Sec title="Additional" accent="#16a34a">
                  <div className="r-grid-3">
                    <div>
                      <label>Album Type</label>
                      <select
                        value={form.album_type}
                        onChange={(e) => setField("album_type", e.target.value)}
                      >
                        {ALBUM_TYPES.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label>Payment Taken By</label>
                      <input
                        value={form.payment_by}
                        onChange={(e) => setField("payment_by", e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                  </div>
                </Sec>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{
                      flex: 1,
                      padding: "13px 0",
                      background: saving ? "var(--bg3)" : "var(--amber)",
                      color: saving ? "var(--text-dim)" : "#000",
                      borderRadius: 8,
                      fontSize: 15,
                      fontWeight: 800,
                    }}
                  >
                    {saving ? "Saving…" : "✓ Save Changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      padding: "13px 20px",
                      background: "var(--danger-bg)",
                      color: "var(--red)",
                      border: "1px solid var(--red)",
                      borderRadius: 8,
                      fontWeight: 800,
                    }}
                  >
                    Delete Job
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </Shell>

      {confirmDelete && job && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--overlay)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9000,
          }}
          onClick={() => setConfirmDelete(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--bg1)",
              border: "1px solid var(--red)",
              borderRadius: 12,
              padding: 24,
              width: "100%",
              maxWidth: 400,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--red)",
                  textTransform: "uppercase",
                  letterSpacing: ".1em",
                  marginBottom: 8,
                }}
              >
                ⚠ Confirm Delete (Admin)
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: "var(--amber)",
                  fontFamily: "var(--fm)",
                }}
              >
                {job.job_no}
              </div>
              <div style={{ fontSize: 14, color: "var(--text-pri)" }}>
                {job.customer}
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-dim)",
                  marginTop: 10,
                }}
              >
                This bypasses all normal restrictions and permanently deletes
                the job card and all its logs. This cannot be undone.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={handleDelete}
                style={{
                  flex: 1,
                  padding: "12px 0",
                  background: "var(--red)",
                  color: "var(--text-pri)",
                  borderRadius: 8,
                  fontWeight: 800,
                  fontSize: 15,
                }}
              >
                ✕ Yes, Delete
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                style={{
                  padding: "12px 18px",
                  background: "var(--bg3)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontWeight: 700,
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}

// ── 3. OVERDUE DELIVERY ALERT ─────────────────────────────────────────────────
// Jobs that are past their delivery date but still in the pipeline.
// Computed from `active` jobs - no backend needed.

function OverdueAlert({ active }) {
  const isMobile = useIsMobile();
  const now = Date.now();
  const overdue = active.filter(
    (job) => new Date(job.dele_date).getTime() < now,
  );
  if (overdue.length === 0) return null;

  return (
    <div
      className="pulse"
      style={{
        background: "#180000",
        border: "1px solid var(--red)",
        borderRadius: 8,
        padding: "12px 14px",
        marginBottom: 10,
        flex: 1,
        minWidth: 280,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <TriangleAlert size={isMobile ? 14 : 18} color="var(--danger-text)" />
        <span
          style={{
            fontFamily: "var(--fd)",
            fontWeight: 800,
            fontSize: isMobile ? 12 : 14,
            color: "var(--red)",
            letterSpacing: ".04em",
          }}
        >
          {overdue.length} JOB{overdue.length > 1 ? "S" : ""} PAST DELIVERY DATE
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {overdue.map((job) => {
          const daysLate = Math.ceil(
            (now - new Date(job.dele_date).getTime()) / 86400000,
          );
          const currentDept = [
            "PRINTING",
            "LAMINATING",
            "LASER_CUTTING",
            "BINDING",
          ].find((d) => {
            const f = {
              PRINTING: "status_printing",
              LAMINATING: "status_laminating",
              LASER_CUTTING: "status_laser_cutting",
              BINDING: "status_binding",
            }[d];
            return job[f] === "IN_PROGRESS";
          });
          return (
            <div
              key={job.id}
              style={{
                background: "rgba(229,62,62,.08)",
                border: "1px solid rgba(229,62,62,.2)",
                borderRadius: 6,
                padding: "7px 10px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--fm)",
                    fontSize: 12,
                    color: "#ffffff",
                    fontWeight: 700,
                    letterSpacing: ".1em",
                  }}
                >
                  {job.job_no}
                </span>
                <span style={{ fontSize: 12, color: "#ffff", fontWeight: 600 }}>
                  {job.customer}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {currentDept && !isMobile && (
                  <span style={{ fontSize: 11, color: "#ffff" }}>
                    @{" "}
                    {
                      {
                        PRINTING: "Print",
                        LAMINATING: "Lam",
                        LASER_CUTTING: "Laser",
                        BINDING: "Bind",
                      }[currentDept]
                    }
                  </span>
                )}
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 3,
                    background: "var(--red)",
                    color: "#fff",
                    letterSpacing: ".1em",
                  }}
                >
                  {daysLate}d late
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 4. THROUGHPUT TICKER ──────────────────────────────────────────────────────
// Shows how many jobs were completed in the last N hours - live velocity.
// Computed from `done` (last-24h completed jobs array).

function ThroughputTicker({ done, hideHeader = false }) {
  const [, setTick] = useState(0);
  const isMobile = useIsMobile();

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const toMs = (ts) => {
    if (!ts) return 0;
    return new Date(ts.endsWith("Z") ? ts : ts + "Z").getTime();
  };

  const SLOTS = [
    { startH: 0, label: "12am", sub: "4am" },
    { startH: 4, label: "4am", sub: "8am" },
    { startH: 8, label: "8am", sub: "12pm" },
    { startH: 12, label: "12pm", sub: "4pm" },
    { startH: 16, label: "4pm", sub: "8pm" },
    { startH: 20, label: "8pm", sub: "12am" },
  ];

  // Count completions per 4-hour slot
  const counts = [0, 0, 0, 0, 0, 0];
  done.forEach((j) => {
    const raw = j.completed_at ?? j.updated_at;
    if (!raw) return;
    const h = parseUTC(raw)?.getHours();
    const idx = Math.floor(h / 4);
    if (idx >= 0 && idx < 6) counts[idx]++;
  });

  const maxCount = Math.max(...counts, 1);
  const totalToday = done.length;
  const nowHour = new Date().getHours();
  const activeSlot = Math.floor(nowHour / 4);

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: "14px 16px",
            }
      }
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: hideHeader ? "flex-end" : "space-between",
          marginBottom: 14,
          gap: 8,
        }}
      >
        {!hideHeader && (
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".12em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Throughput - Today
          </span>
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            background: "var(--bg2)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "4px 10px",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: isMobile ? 30 : 35,
              fontWeight: 900,
              lineHeight: 1,
              color: totalToday > 0 ? "var(--green)" : "var(--text-dim)",
            }}
          >
            {totalToday}
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--text-pri)",
                textTransform: "uppercase",
                letterSpacing: ".08em",
                lineHeight: 1.3,
              }}
            >
              Total
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--text-pri)",
                textTransform: "uppercase",
                letterSpacing: ".08em",
                lineHeight: 1.3,
              }}
            >
              Albums
            </span>
          </div>
        </div>
      </div>

      {/* Timeline grid - 6 cols desktop, 3 cols mobile */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(3, 1fr)" : "repeat(6, 1fr)",
          gap: isMobile ? 6 : 5,
        }}
      >
        {SLOTS.map((slot, i) => {
          const count = counts[i];
          const isCurrent = i === activeSlot;
          const isFuture = i > activeSlot;
          const barPct = (count / maxCount) * 100;

          // Color logic
          let numColor, lblColor, barColor, borderTop;
          if (isFuture) {
            numColor = "var(--text-pri)";
            lblColor = "var(--text-pri)";
            barColor = "var(--text-pri)";
            borderTop = "2px solid var(--bg1)";
          } else if (isCurrent) {
            numColor = count > 10 ? "#0caeee" : "var(--text-pri)";
            lblColor = "#0caeee";
            barColor = "#0caeee";
            borderTop = "2px solid #0caeee";
          } else if (count > 5 && count <= 10) {
            numColor = "#b30cd4";
            lblColor = "var(--text-pri)";
            barColor = "#b30cd4";
            borderTop = "2px solid #b30cd4";
          } else if (count > 0 && count < 5) {
            numColor = "#fd2d26";
            lblColor = "var(--text-pri)";
            barColor = "#fd2d26";
            borderTop = "2px solid #fd2d26";
          } else if (count > 10) {
            numColor = "#22c55e";
            lblColor = "var(--text-pri)";
            barColor = "#22c55e";
            borderTop = "2px solid #22c55e";
          } else {
            numColor = "var(--text-pri)";
            lblColor = "var(--text-pri)";
            barColor = "var(--bg3)";
            borderTop = "2px solid var(--bg2)";
          }

          return (
            <div
              key={i}
              style={{
                background: "var(--surface-sunken)",
                border: `3px solid ${isCurrent ? "#0caeee" : "var(--bg2)"}`,
                borderTop,
                borderRadius: 8,
                padding: isMobile ? "10px 6px 8px" : "10px 6px 8px",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 5,
                position: "relative",
                opacity: isFuture ? 0.3 : 1,
                transition: "opacity 0.3s",
              }}
            >
              {/* Current slot green dot */}
              {isCurrent && (
                <div
                  style={{
                    position: "absolute",
                    top: -8,
                    left: "50%",
                    transform: "translateX(-50%)",
                  }}
                >
                  <Activity size={15} color="#0caeee" className="blink" />
                </div>
              )}

              {/* Count number */}
              <div
                style={{
                  fontFamily: "var(--fm)",
                  fontSize: isMobile ? 24 : 20,
                  fontWeight: 900,
                  lineHeight: 1,
                  color: numColor,
                }}
              >
                {isFuture ? "-" : count}
              </div>

              {/* Time label */}
              <div
                style={{
                  fontSize: isMobile ? 11 : 12,
                  fontWeight: 700,
                  letterSpacing: ".05em",
                  textTransform: "uppercase",
                  color: lblColor,
                  lineHeight: 1.4,
                }}
              >
                {slot.label}
                <br />
                {slot.sub}
              </div>

              {/* Mini bar */}
              <div
                style={{
                  width: "100%",
                  height: 3,
                  background: "var(--bg3)",
                  borderRadius: 2,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    borderRadius: 2,
                    width: `${isFuture ? 0 : barPct}%`,
                    background: barColor,
                    transition: "width 0.5s ease",
                    minWidth: count > 0 ? 2 : 0,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RebindBox({ rebind, dayLabel, monthLabel, onClick }) {
  return (
    <div
      role="button"
      tabIndex={0}
      title="Click to see rebind list"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onClick?.();
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "6px 12px",
        background: "#f2f2f2",
        border: "1px solid #ccc",
        borderRight: "4px solid #0ea5e9",
        borderRadius: 6,
        cursor: "pointer",
      }}
    >
      <span
        style={{
          fontSize: 11,
          fontWeight: 800,
          color: "#0ea5e9",
          textTransform: "uppercase",
          letterSpacing: ".06em",
        }}
      >
        Rebind Albums
      </span>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: 10, color: "#333", letterSpacing: ".08em" }}>
          {dayLabel}
        </div>
        <div style={{ fontSize: 18, fontWeight: 800, color: "#3c24a5" }}>
          {rebind.daily}
        </div>
      </div>
      <div style={{ width: 1, alignSelf: "stretch", background: "#bbb" }} />
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: 10, color: "#333", letterSpacing: ".08em" }}>
          {monthLabel}
        </div>
        <div style={{ fontSize: 18, fontWeight: 800, color: "#2ECC71" }}>
          {rebind.monthly}
        </div>
      </div>
      <ChevronRight size={16} style={{ color: "#0ea5e9" }} />
    </div>
  );
}

function RebindListModal({ onClose }) {
  const isMobile = useIsMobile();
  const accent = "#157faf";
  const [selDate, setSelDate] = useState(null); // null = today
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null); // data | "loading" | "error"
  const [counts, setCounts] = useState(null);
  const [showCal, setShowCal] = useState(false);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [viewJob, setViewJob] = useState(null);

  useEffect(() => {
    setResult("loading");
    api
      .printingRebindJobs(selDate, page)
      .then(setResult)
      .catch(() => setResult("error"));
  }, [selDate, page]);

  useEffect(() => {
    api
      .printingRebind(selDate)
      .then(setCounts)
      .catch(() => {});
  }, [selDate]);

  useEffect(() => {
    if (!showCal) return;
    api
      .printingRebindDates(calYear, calMonth)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [showCal, calYear, calMonth]);

  const dateObj = selDate ? new Date(selDate + "T00:00:00") : null;
  const dayLabel = dateObj
    ? dateObj.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
    : "Today";
  const monthLabel = dateObj
    ? dateObj.toLocaleDateString("en-GB", { month: "long" })
    : "Monthly";

  function pickDate(dt) {
    setSelDate(dt);
    setPage(1);
    setShowCal(false);
  }
  function pickToday() {
    setSelDate(null);
    setPage(1);
    setShowCal(false);
  }

  const ok = result && result !== "loading" && result !== "error";

  return (
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "var(--overlay)",
          display: "flex",
          alignItems: isMobile ? "flex-end" : "center",
          justifyContent: "center",
          zIndex: 9400,
        }}
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: "var(--bg1)",
            border: `1px solid ${accent}`,
            borderRadius: isMobile ? "16px 16px 0 0" : 12,
            padding: 20,
            width: "100%",
            maxWidth: 560,
            maxHeight: isMobile ? "92dvh" : "88vh",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-dim)",
                  textTransform: "uppercase",
                  letterSpacing: ".1em",
                }}
              >
                Printing
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: accent }}>
                Rebind Albums List
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                padding: "8px 12px",
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 6,
                fontWeight: 700,
              }}
            >
              ✕
            </button>
          </div>

          {counts && (
            <div
              style={{
                display: "flex",
                gap: 20,
                background: "var(--bg2)",
                border: `1px solid ${accent}55`,
                borderTop: `3px solid ${accent}`,
                borderRadius: 8,
                padding: "10px 14px",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 10,
                    color: "var(--text-dim)",
                    letterSpacing: ".08em",
                  }}
                >
                  {dayLabel.toUpperCase()}
                </div>
                <div
                  style={{ fontSize: 24, fontWeight: 900, color: "#3c24a5" }}
                >
                  {counts.daily}
                </div>
              </div>
              <div style={{ width: 1, background: "var(--border)" }} />
              <div>
                <div
                  style={{
                    fontSize: 10,
                    color: "var(--text-dim)",
                    letterSpacing: ".08em",
                  }}
                >
                  {monthLabel.toUpperCase()}
                </div>
                <div
                  style={{ fontSize: 24, fontWeight: 900, color: "#2ECC71" }}
                >
                  {counts.monthly}
                </div>
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              onClick={pickToday}
              style={{
                padding: "6px 14px",
                fontSize: 12,
                fontWeight: 700,
                borderRadius: 4,
                background: !selDate ? "#2ECC71" : "var(--bg3)",
                color: !selDate ? "#fff" : "var(--text-sec)",
              }}
            >
              Today
            </button>
            <button
              onClick={() => setShowCal((p) => !p)}
              style={{
                padding: "6px 14px",
                fontSize: 12,
                fontWeight: 700,
                borderRadius: 4,
                background: selDate ? "#3c24a5" : "var(--bg3)",
                color: selDate ? "#fff" : "var(--text-sec)",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Calendar size={12} />
              {selDate ? dayLabel : "Pick a day"}
            </button>
          </div>

          {showCal && (
            <div style={{ width: "100%", maxWidth: 280 }}>
              <EntryCalendar
                year={calYear}
                month={calMonth}
                onYearMonth={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                dotDays={dotDays}
                selectedDate={selDate || ""}
                onSelect={pickDate}
                accent={accent}
              />
            </div>
          )}

          {result === "loading" && (
            <div
              style={{
                textAlign: "center",
                padding: "16px 0",
                color: "var(--text-dim)",
                fontSize: 12,
              }}
            >
              Loading…
            </div>
          )}
          {result === "error" && (
            <div style={{ color: "var(--red)", fontSize: 12 }}>
              ⚠ Failed to load list.
            </div>
          )}

          {ok && result.jobs.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "24px 0",
                color: "var(--text-dim)",
                fontSize: 13,
              }}
            >
              No rebind albums {selDate ? `on ${dayLabel}` : "today"}.
            </div>
          )}

          {ok && result.jobs.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {result.jobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => setViewJob(j)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    textAlign: "left",
                    background: "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderLeft: `4px solid ${accent}`,
                    borderRadius: 6,
                    padding: "9px 12px",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--fm)",
                      fontSize: 13,
                      fontWeight: 800,
                      color: "var(--amber)",
                      flexShrink: 0,
                    }}
                  >
                    {j.job_no}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      color: "var(--text-pri)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {j.customer}
                    {j.couple_name ? ` / ${j.couple_name}` : ""}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--text-dim)",
                      flexShrink: 0,
                    }}
                  >
                    {j.print_size || "-"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {ok && result.pages > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                style={{
                  padding: "5px 12px",
                  background: "var(--bg2)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                ◀ Prev
              </button>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                {page} / {result.pages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(result.pages, p + 1))}
                disabled={page === result.pages}
                style={{
                  padding: "5px 12px",
                  background: "var(--bg2)",
                  color: "var(--text-sec)",
                  border: "1px solid var(--border)",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                Next ▶
              </button>
            </div>
          )}
        </div>
      </div>

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={() => {}}
        />
      )}
    </>
  );
}

function DeptTotalsPanel({ addToast, hideHeader = false }) {
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(null); // dept key
  const [dateByDept, setDateByDept] = useState({}); // deptKey -> "YYYY-MM-DD" | null (null = today)
  const [pageByDept, setPageByDept] = useState({});
  const [jobsCache, setJobsCache] = useState({});
  const [calOpenDept, setCalOpenDept] = useState(null);
  const [dotDays, setDotDays] = useState({});
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [viewJob, setViewJob] = useState(null);
  const [selectedMonthTotal, setSelectedMonthTotal] = useState({});
  const [rebind, setRebind] = useState(null);
     const [showRebindList, setShowRebindList] = useState(false);
  const isMobile = useIsMobile();

  const printingDate = dateByDept["PRINTING"] ?? null;

  usePolling(() =>
    api
      .deptStats()
      .then(setIfChanged(setData))
      .catch(() => {}),
  );

  usePolling(
    () =>
      api
        .printingRebind(printingDate)
        .then(setIfChanged(setRebind))
        .catch(() => {}),
    POLL_INTERVAL_MS,
    true,
    printingDate,
  );

  const rows = [
    { key: "PENDING_PRINT", label: "Pending", tag: "AWAITING PRINT" },
    { key: "PRINTING", label: "Printing", tag: null },
    { key: "LAMINATING", label: "Accubinding", tag: null },
    { key: "LASER_CUTTING", label: "Covers", tag: null },
    { key: "BINDING", label: "Binding", tag: "COMPLETE" },
  ];

  function cacheKeyFor(dept, date, page) {
    return `${dept}-${date || "today"}-${page}`;
  }

  async function loadJobs(dept, date, page) {
    const key = cacheKeyFor(dept, date, page);
    setJobsCache((c) => ({ ...c, [key]: "loading" }));
    try {
      const res =
        dept === "PENDING_PRINT"
          ? await api.pendingPrintJobs("", page)
          : await api.stationHistory(dept, "", page, date || "");
      setJobsCache((c) => ({ ...c, [key]: res }));
    } catch {
      setJobsCache((c) => ({ ...c, [key]: "error" }));
    }
  }

  function toggleDept(deptKey) {
    if (expanded === deptKey) {
      setExpanded(null);
      setCalOpenDept(null);
      return;
    }
    setExpanded(deptKey);
    setCalOpenDept(null);
    const date = dateByDept[deptKey] ?? null;
    const page = pageByDept[deptKey] ?? 1;
    loadJobs(deptKey, date, page);
  }

  async function loadMonthlyTotalForDate(deptKey, dateStr) {
    const [y, m] = dateStr.split("-").map(Number);
    try {
      const counts = await api.stationHistoryDates(deptKey, y, m);
      const total = Object.values(counts).reduce((s, c) => s + c, 0);
      setSelectedMonthTotal((prev) => ({ ...prev, [deptKey]: total }));
    } catch {
      setSelectedMonthTotal((prev) => ({ ...prev, [deptKey]: 0 }));
    }
  }

  function selectDate(deptKey, date) {
    setDateByDept((d) => ({ ...d, [deptKey]: date }));
    setPageByDept((p) => ({ ...p, [deptKey]: 1 }));
    setCalOpenDept(null);
    loadJobs(deptKey, date, 1);
    if (deptKey !== "PENDING_PRINT") loadMonthlyTotalForDate(deptKey, date);
  }

  function selectToday(deptKey) {
    setDateByDept((d) => ({ ...d, [deptKey]: null }));
    setPageByDept((p) => ({ ...p, [deptKey]: 1 }));
    setCalOpenDept(null);
    loadJobs(deptKey, null, 1);
    setSelectedMonthTotal((prev) => {
      const next = { ...prev };
      delete next[deptKey];
      return next;
    });
  }

  function changePage(deptKey, newPage) {
    setPageByDept((p) => ({ ...p, [deptKey]: newPage }));
    const date = dateByDept[deptKey] ?? null;
    loadJobs(deptKey, date, newPage);
  }

  function openCalendar(deptKey) {
    const isOpen = calOpenDept === deptKey;
    setCalOpenDept(isOpen ? null : deptKey);
    if (!isOpen) {
      const now = new Date();
      setCalYear(now.getFullYear());
      setCalMonth(now.getMonth() + 1);
      api
        .stationHistoryDates(deptKey, now.getFullYear(), now.getMonth() + 1)
        .then(setDotDays)
        .catch(() => setDotDays({}));
    }
  }

  function calNav(deptKey, y, m) {
    setCalYear(y);
    setCalMonth(m);
    api
      .stationHistoryDates(deptKey, y, m)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "#a8a5a5",
              border: "1px solid #8f8c8c",
              borderRadius: 12,
              padding: "14px 16px",
              marginBottom: 16,
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            fontSize: 16,
            fontWeight: 800,
            color: "#111",
            marginBottom: 12,
          }}
        >
          Department Totals
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "20px 0",
            color: "#333",
            fontSize: 13,
            letterSpacing: ".05em",
          }}
        >
          LOADING…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((r) => {
            const daily = data.daily?.[r.key] ?? 0;
            const monthly = data.monthly?.[r.key] ?? 0;
            const isPending = r.key === "PENDING_PRINT";
            const pendingCount = data.pending_print_count ?? 0;
            const isOpen = expanded === r.key;
            const selDate = dateByDept[r.key] ?? null;
            const page = pageByDept[r.key] ?? 1;
            const result = jobsCache[cacheKeyFor(r.key, selDate, page)];
            const isCalOpen = calOpenDept === r.key;

            let dayLabel = "Today";
            let dayValue = daily;
            let monthLabel = "Monthly";
            let monthValue = monthly;

            if (!isPending && selDate) {
              const dObj = new Date(selDate + "T00:00:00");
              dayLabel = dObj.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
              });
              monthLabel = dObj.toLocaleDateString("en-GB", {
                month: "long",
              });
              dayValue =
                result && result !== "loading" && result !== "error"
                  ? result.total
                  : "…";
              monthValue = selectedMonthTotal[r.key] ?? "…";
            }

            const showRebind = r.key === "PRINTING" && !!rebind;

            return (
              <div
                key={r.key}
                style={{
                  background: "#e6e6e6",
                  borderLeft: "4px solid #111",
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={() => toggleDept(r.key)}
                  style={{
                    width: "100%",
                    padding: "14px 18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    background: "transparent",
                    textAlign: "left",
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <ChevronDown
                      size={16}
                      style={{
                        color: "#444",
                        transition: "transform .2s ease",
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                      }}
                    />
                    <span
                      style={{ fontSize: 15, fontWeight: 800, color: "#111" }}
                    >
                      {r.label}
                    </span>
                    {r.tag && (
                      <span
                        style={{ fontSize: 10, fontWeight: 700, color: "#555" }}
                      >
                        ({r.tag})
                      </span>
                    )}
                  </div>

                  {isPending ? (
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#333",
                          letterSpacing: ".08em",
                        }}
                      >
                        NOT PRINTED YET
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: "#d97706",
                        }}
                      >
                        {pendingCount}
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{ display: "flex", gap: 24, alignItems: "center" }}
                    >
                      {/* Desktop: Rebind box sits BEFORE Today | Monthly */}
                      {showRebind && !isMobile && (
                        <RebindBox
                          rebind={rebind}
                          dayLabel={dayLabel}
                          monthLabel={monthLabel}
                          onClick={() => setShowRebindList(true)}
                        />
                      )}

                      <div
                        style={{
                          display: "flex",
                          gap: 20,
                          alignItems: "center",
                        }}
                      >
                        <div style={{ textAlign: "right" }}>
                          <div
                            style={{
                              fontSize: 11,
                              color: "#333",
                              letterSpacing: ".08em",
                            }}
                          >
                            {dayLabel}
                          </div>
                          <div
                            style={{
                              fontSize: 20,
                              fontWeight: 800,
                              color: "#3c24a5",
                            }}
                          >
                            {dayValue}
                          </div>
                        </div>
                        <div
                          style={{ width: 1, height: 30, background: "#bbb" }}
                        />
                        <div style={{ textAlign: "right" }}>
                          <div
                            style={{
                              fontSize: 11,
                              color: "#333",
                              letterSpacing: ".08em",
                            }}
                          >
                            {monthLabel}
                          </div>
                          <div
                            style={{
                              fontSize: 20,
                              fontWeight: 800,
                              color: "#2ECC71",
                            }}
                          >
                            {monthValue}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </button>

                {/* Mobile: Rebind strip under the row (outside the button) */}
                {showRebind && isMobile && (
                  <div style={{ margin: "0 14px 12px" }}>
                    <RebindBox
                      rebind={rebind}
                      dayLabel={dayLabel}
                      monthLabel={monthLabel}
                      onClick={() => setShowRebindList(true)}
                    />
                  </div>
                )}

                {isOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 14px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    {!isPending && (
                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          alignItems: "center",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          onClick={() => selectToday(r.key)}
                          style={{
                            padding: "5px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            borderRadius: 4,
                            background: !selDate ? "#2ECC71" : "#ddd",
                            color: !selDate ? "#fff" : "#333",
                          }}
                        >
                          Today
                        </button>

                        <button
                          onClick={() => openCalendar(r.key)}
                          style={{
                            padding: "5px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            borderRadius: 4,
                            background: selDate ? "#3c24a5" : "#ddd",
                            color: selDate ? "#fff" : "#333",
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <Calendar size={12} />
                          {selDate
                            ? new Date(
                                selDate + "T00:00:00",
                              ).toLocaleDateString("en-GB", {
                                day: "2-digit",
                                month: "short",
                              })
                            : "Pick a day"}
                        </button>
                      </div>
                    )}

                    {isPending && (
                      <div style={{ fontSize: 11, color: "#555" }}>
                        Live backlog - jobs entered but printing hasn't started
                        yet (any date).
                      </div>
                    )}

                    {!isPending && isCalOpen && (
                      <div style={{ width: "100%", maxWidth: 260 }}>
                        <EntryCalendar
                          year={calYear}
                          month={calMonth}
                          onYearMonth={(y, m) => calNav(r.key, y, m)}
                          dotDays={dotDays}
                          selectedDate={selDate || ""}
                          onSelect={(dt) => selectDate(r.key, dt)}
                          accent="#3c24a5"
                        />
                      </div>
                    )}

                    {result === "loading" && (
                      <div
                        style={{
                          fontSize: 12,
                          color: "#555",
                          padding: "6px 0",
                        }}
                      >
                        Loading…
                      </div>
                    )}
                    {result === "error" && (
                      <div
                        style={{
                          fontSize: 12,
                          color: "#b91c1c",
                          padding: "6px 0",
                        }}
                      >
                        Failed to load jobs.
                      </div>
                    )}
                    {result && result !== "loading" && result !== "error" && (
                      <>
                        {result.jobs.length === 0 ? (
                          <div
                            style={{
                              fontSize: 12,
                              color: "#555",
                              padding: "6px 0",
                            }}
                          >
                            No jobs found.
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                              maxHeight: 260,
                              overflowY: "auto",
                            }}
                          >
                            {result.jobs.map((j) => {
                              const dash = (v) =>
                                v !== null &&
                                v !== undefined &&
                                String(v).trim() !== ""
                                  ? v
                                  : "-";

                              // desktop columns: [value, width]
                              const cols = [
                                [j.job_no, "70px"],
                                [dash(j.customer), "1.5fr"],
                                [dash(j.couple_name), "1.5fr"],
                                [dash(j.print_size), "80px"],
                                [dash(j.print_pages), "55px"],
                                [dash(j.laser_cover_type), "1fr"],
                                [dash(j.box_type), "1.3fr"],
                                [dash(j.delivery_type), "90px"],
                              ];

                              return (
                                <button
                                  key={j.id}
                                  onClick={() => setViewJob(j)}
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    gap: 8,
                                    width: "100%",
                                    background: "#fff",
                                    border: "1px solid #ddd",
                                    borderRadius: 4,
                                    padding: "8px 10px",
                                    textAlign: "left",
                                    cursor: "pointer",
                                  }}
                                >
                                  {isMobile ? (
                                    <>
                                      <span
                                        style={{
                                          fontSize: 12,
                                          fontWeight: 700,
                                          color: "#111",
                                        }}
                                      >
                                        {j.job_no}
                                      </span>
                                      <span
                                        style={{ fontSize: 12, color: "#333" }}
                                      >
                                        {j.customer}
                                      </span>
                                    </>
                                  ) : (
                                    <div
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns: cols
                                          .map((c) => c[1])
                                          .join(" "),
                                        columnGap: 0,
                                        alignItems: "center",
                                        width: "100%",
                                        fontSize: 12,
                                        color: "#333",
                                      }}
                                    >
                                      {cols.map(([val], i) => (
                                        <div
                                          key={i}
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 10,
                                            minWidth: 0,
                                            paddingRight: 10,
                                          }}
                                        >
                                          {i > 0 && (
                                            <span
                                              style={{
                                                color: "#999",
                                                flexShrink: 0,
                                              }}
                                            >
                                              |
                                            </span>
                                          )}
                                          <span
                                            title={String(val)}
                                            style={{
                                              fontWeight: i === 0 ? 800 : 500,
                                              color:
                                                i === 0
                                                  ? "#111"
                                                  : val === "-"
                                                    ? "#999"
                                                    : "#333",
                                              textTransform:
                                                i === 0 ? "none" : "uppercase",
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              whiteSpace: "nowrap",
                                            }}
                                          >
                                            {val}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {result.pages > 1 && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 8,
                              marginTop: 4,
                            }}
                          >
                            <button
                              onClick={() =>
                                changePage(r.key, Math.max(1, page - 1))
                              }
                              disabled={page === 1}
                              style={{
                                padding: "4px 10px",
                                background: "#ddd",
                                color: "#333",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              ◀ Prev
                            </button>
                            <span style={{ fontSize: 11, color: "#333" }}>
                              {page} / {result.pages}
                            </span>
                            <button
                              onClick={() =>
                                changePage(
                                  r.key,
                                  Math.min(result.pages, page + 1),
                                )
                              }
                              disabled={page === result.pages}
                              style={{
                                padding: "4px 10px",
                                background: "#ddd",
                                color: "#333",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              Next ▶
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
      {showRebindList && (
        <RebindListModal onClose={() => setShowRebindList(false)} />
      )}
    </div>
  );
}

const ALBUM_BREAKDOWN_TYPES = [
  { key: "NORMAL", label: "Magazine Album", accent: "#16a34a" },
  { key: "STORY", label: "Story Album", accent: "#7c3aed" },
  { key: "REBIND", label: "Rebind Album", accent: "#0ea5e9" },
];

function AlbumTypeBreakdownPanel({ dept, accent = "var(--amber)" }) {
  const [data, setData] = useState(null);
  const [selectedDate, setSelDate] = useState(null); // null = today
  const [showCal, setShowCal] = useState(false);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [expandedType, setExpandedType] = useState(null);
  const [page, setPage] = useState(1);
  const [jobsResult, setJobsResult] = useState(null);
  const [viewJob, setViewJob] = useState(null);

  const reload = useCallback(() => {
    api
      .albumBreakdown(dept, selectedDate || undefined)
      .then(setData)
      .catch(() => {});
  }, [dept, selectedDate]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const t = setInterval(() => !document.hidden && reload(), 30000);
    return () => clearInterval(t);
  }, [reload]);

  useEffect(() => {
    if (!showCal) return;
    api
      .albumBreakdownDates(dept, calYear, calMonth)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [dept, calYear, calMonth, showCal]);

  async function loadJobs(type, pg) {
    setJobsResult("loading");
    try {
      setJobsResult(
        await api.albumJobsList(dept, type, selectedDate || undefined, pg),
      );
    } catch {
      setJobsResult("error");
    }
  }

  function toggleType(key) {
    if (expandedType === key) {
      setExpandedType(null);
      setJobsResult(null);
      return;
    }
    setExpandedType(key);
    setPage(1);
    loadJobs(key, 1);
  }

  function changePage(pg) {
    setPage(pg);
    loadJobs(expandedType, pg);
  }

  const dateLabel = selectedDate
    ? new Date(selectedDate + "T00:00:00").toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
      })
    : "Today";

  return (
    <div
      style={{
        background: "var(--card-bg)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: "12px 14px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
          flexWrap: "wrap",
          gap: 6,
        }}
      >
        <span
          style={{
            fontFamily: "var(--fd)",
            fontSize: 12,
            fontWeight: 900,
            letterSpacing: ".1em",
            textTransform: "uppercase",
            color: "var(--text-pri)",
          }}
        >
          Album Type Breakdown
        </span>
        <button
          onClick={() => setShowCal((p) => !p)}
          style={{
            padding: "4px 10px",
            fontSize: 11,
            fontWeight: 700,
            borderRadius: 5,
            background: selectedDate ? accent : "var(--bg3)",
            color: selectedDate ? "#000" : "var(--text-sec)",
            border: `1px solid ${selectedDate ? accent : "var(--border)"}`,
            display: "flex",
            alignItems: "center",
            gap: 5,
          }}
        >
          <Calendar size={12} /> {dateLabel}
        </button>
      </div>

      {showCal && (
        <div style={{ marginBottom: 10, maxWidth: 260 }}>
          <EntryCalendar
            year={calYear}
            month={calMonth}
            onYearMonth={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            dotDays={dotDays}
            selectedDate={selectedDate || slDateStr(new Date())}
            onSelect={(dt) => {
              setSelDate(dt);
              setExpandedType(null);
            }}
            onAfterSelect={() => setShowCal(false)}
            accent={accent}
          />
          {selectedDate && (
            <button
              onClick={() => {
                setSelDate(null);
                setExpandedType(null);
                setShowCal(false);
              }}
              style={{
                marginTop: 6,
                width: "100%",
                padding: "6px 0",
                fontSize: 11,
                fontWeight: 700,
                color: "var(--red)",
                background: "var(--bg2)",
                borderRadius: 4,
                border: "1px solid var(--border)",
              }}
            >
              ✕ Clear - back to Today
            </button>
          )}
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "14px 0",
            color: "var(--text-dim)",
            fontSize: 12,
          }}
        >
          Loading…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {ALBUM_BREAKDOWN_TYPES.map((t) => {
            const d = data.daily?.[t.key] ?? 0;
            const m = data.monthly?.[t.key] ?? 0;
            const isOpen = expandedType === t.key;
            return (
              <div
                key={t.key}
                style={{
                  background: "var(--surface-sunken)",
                  border: `1px solid ${t.accent}33`,
                  borderLeft: `3px solid ${t.accent}`,
                  borderRadius: 6,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={() => toggleType(t.key)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 10px",
                    background: "transparent",
                    textAlign: "left",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: t.accent,
                      textTransform: "uppercase",
                      letterSpacing: ".05em",
                    }}
                  >
                    {t.label}
                  </span>
                  <div style={{ display: "flex", gap: 14 }}>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 9,
                          color: "var(--text-dim)",
                          letterSpacing: ".1em",
                        }}
                      >
                        {selectedDate ? "DAY" : "TODAY"}
                      </div>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 800,
                          color: "var(--text-pri)",
                        }}
                      >
                        {d}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 9,
                          color: "var(--text-dim)",
                          letterSpacing: ".1em",
                        }}
                      >
                        MONTH
                      </div>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 800,
                          color: "var(--amber)",
                        }}
                      >
                        {m}
                      </div>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 10px 10px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    {jobsResult === "loading" && (
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-dim)",
                          padding: "4px 0",
                        }}
                      >
                        Loading…
                      </div>
                    )}
                    {jobsResult === "error" && (
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--red)",
                          padding: "4px 0",
                        }}
                      >
                        Failed to load.
                      </div>
                    )}
                    {jobsResult &&
                      jobsResult !== "loading" &&
                      jobsResult !== "error" && (
                        <>
                          {jobsResult.jobs.length === 0 ? (
                            <div
                              style={{
                                fontSize: 11,
                                color: "var(--text-dim)",
                                padding: "4px 0",
                              }}
                            >
                              No jobs.
                            </div>
                          ) : (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 4,
                                maxHeight: 220,
                                overflowY: "auto",
                              }}
                            >
                              {jobsResult.jobs.map((j) => (
                                <button
                                  key={j.id}
                                  onClick={() => setViewJob(j)}
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    background: "var(--bg2)",
                                    border: "1px solid var(--border)",
                                    borderRadius: 4,
                                    padding: "6px 10px",
                                    textAlign: "left",
                                  }}
                                >
                                  <span
                                    style={{
                                      fontFamily: "var(--fm)",
                                      fontSize: 12,
                                      fontWeight: 800,
                                      color: t.accent,
                                    }}
                                  >
                                    {j.job_no}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: "var(--text-sec)",
                                    }}
                                  >
                                    {j.customer}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                          {jobsResult.pages > 1 && (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                                marginTop: 2,
                              }}
                            >
                              <button
                                onClick={() =>
                                  changePage(Math.max(1, page - 1))
                                }
                                disabled={page === 1}
                                style={{
                                  padding: "3px 9px",
                                  background: "var(--bg2)",
                                  color: "var(--text-sec)",
                                  border: "1px solid var(--border)",
                                  borderRadius: 4,
                                  fontSize: 10,
                                  fontWeight: 700,
                                }}
                              >
                                ◀
                              </button>
                              <span
                                style={{
                                  fontSize: 11,
                                  color: "var(--text-dim)",
                                }}
                              >
                                {page}/{jobsResult.pages}
                              </span>
                              <button
                                onClick={() =>
                                  changePage(
                                    Math.min(jobsResult.pages, page + 1),
                                  )
                                }
                                disabled={page === jobsResult.pages}
                                style={{
                                  padding: "3px 9px",
                                  background: "var(--bg2)",
                                  color: "var(--text-sec)",
                                  border: "1px solid var(--border)",
                                  borderRadius: 4,
                                  fontSize: 10,
                                  fontWeight: 700,
                                }}
                              >
                                ▶
                              </button>
                            </div>
                          )}
                        </>
                      )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={() => {}}
        />
      )}
    </div>
  );
}



const PRINTING_MACHINES = [
  {
    key: "GREEN_2",
    label: "Green II",
    albumTypes: ["NORMAL", "STORY", "REBIND"],
    hasThankYou: true,
  },
  {
    key: "GREEN_3",
    label: "Green III",
    albumTypes: ["NORMAL", "STORY", "REBIND"],
    hasThankYou: true,
  },
  {
    key: "GREEN_3_NEW",
    label: "Green IV",
    albumTypes: ["NORMAL", "STORY", "REBIND"],
    hasThankYou: true,
  },
  {
    key: "EPSON",
    label: "Epson",
    albumTypes: ["STORY", "REBIND"],
    hasThankYou: false,
  },
];

const ALBUM_TYPE_LABELS = {
  NORMAL: "Magazine Album",
  STORY: "Story Albums",
  REBIND: "Rebind Albums",
};

function PrintingMachineBreakdownPanel({ hideHeader = false, ym = null }) {
  const [data, setData] = useState(null);
  const [expandedMachine, setExpMachine] = useState(null);
  const [expandedAlbum, setExpAlbum] = useState(null); // `${machine}-${albumType}`
  const [dateByAlbum, setDateByAlbum] = useState({}); // albumKey -> "YYYY-MM-DD" | null (null = this month)
  const [pageByAlbum, setPageByAlbum] = useState({}); // albumKey -> page number
  const [jobsCache, setJobsCache] = useState({}); // cacheKey -> result | "loading" | "error"
  const [calOpenAlbum, setCalOpenAlbum] = useState(null); // only one calendar popover open at a time
  const [dotDays, setDotDays] = useState({});
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const isMobile = useIsMobile();
  const [tycData, setTycData] = useState(null);
  const [tycStats, setTycStats] = useState(null);
  const [viewCard, setViewCard] = useState(null);
  const [selectedMonthTotals, setSelectedMonthTotals] = useState({}); // albumKey -> total for the selected month (album types only)

  useEffect(() => {
    const load = () =>
      api
        .thankYouCardsByMachine(ym)
        .then(setIfChanged(setTycData))
        .catch(() => {});
    load();
        const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, [ym]);

  useEffect(() => {
    const load = () =>
      api
        .printingBreakdown(ym)
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
        const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, [ym]);

  useEffect(() => {
    const load = () =>
      api
        .thankYouCardStats()
        .then(setIfChanged(setTycStats))
        .catch(() => {});
    load();
        const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
      setExpAlbum(null);
      setCalOpenAlbum(null);
      setDateByAlbum({});
      setPageByAlbum({});
      setSelectedMonthTotals({});
    }, [ym]);

  function toggleMachine(mKey) {
    setExpMachine((prev) => (prev === mKey ? null : mKey));
    setExpAlbum(null);
    setCalOpenAlbum(null);
  }

  function cacheKeyFor(machine, at, date, page) {
      return `${machine}-${at}-${date || "month"}-${page}-${ym || "cur"}`;
    }

  async function loadJobs(machine, at, date, page) {
    const key = cacheKeyFor(machine, at, date, page);
    setJobsCache((c) => ({ ...c, [key]: "loading" }));
    try {
      const res =
        at === "THANKYOU"
          ? await api.thankYouCards(machine, date, page, ym)
          : await api.printingJobsList(machine, at, date, page, ym);
      setJobsCache((c) => ({ ...c, [key]: res }));
    } catch {
      setJobsCache((c) => ({ ...c, [key]: "error" }));
    }
  }

  // Only used for the album-type (NORMAL/STORY/REBIND) rows now
  async function loadMonthlyTotalForDate(albumKey, machine, at, dateStr) {
    const [y, m] = dateStr.split("-").map(Number);
    try {
      const counts = await api.printingJobsDates(machine, at, y, m);
      const total = Object.values(counts).reduce((s, c) => s + c, 0);
      setSelectedMonthTotals((prev) => ({ ...prev, [albumKey]: total }));
    } catch {
      setSelectedMonthTotals((prev) => ({ ...prev, [albumKey]: 0 }));
    }
  }

  function openAlbum(albumKey, machine, at) {
    if (expandedAlbum === albumKey) {
      setExpAlbum(null);
      setCalOpenAlbum(null);
      return;
    }
    setExpAlbum(albumKey);
    setCalOpenAlbum(null);
    const date = dateByAlbum[albumKey] ?? null;
    const page = pageByAlbum[albumKey] ?? 1;
    loadJobs(machine, at, date, page);
  }

  function selectDate(albumKey, machine, at, date) {
    setDateByAlbum((d) => ({ ...d, [albumKey]: date }));
    setPageByAlbum((p) => ({ ...p, [albumKey]: 1 }));
    setCalOpenAlbum(null);
    loadJobs(machine, at, date, 1);
    if (at !== "THANKYOU") loadMonthlyTotalForDate(albumKey, machine, at, date);
  }

  function selectThisMonth(albumKey, machine, at) {
    setDateByAlbum((d) => ({ ...d, [albumKey]: null }));
    setPageByAlbum((p) => ({ ...p, [albumKey]: 1 }));
    setCalOpenAlbum(null);
    loadJobs(machine, at, null, 1);
    setSelectedMonthTotals((prev) => {
      const next = { ...prev };
      delete next[albumKey];
      return next;
    });
  }

  function selectToday_TYC(albumKey, machine, at) {
    const todayStr = slDateStr(new Date());
    setDateByAlbum((d) => ({ ...d, [albumKey]: todayStr }));
    setPageByAlbum((p) => ({ ...p, [albumKey]: 1 }));
    setCalOpenAlbum(null);
    loadJobs(machine, at, todayStr, 1);
  }

  function changePage(albumKey, machine, at, newPage) {
    setPageByAlbum((p) => ({ ...p, [albumKey]: newPage }));
    const date = dateByAlbum[albumKey] ?? null;
    loadJobs(machine, at, date, newPage);
  }

  function openCalendar(albumKey, machine, at) {
    const isOpen = calOpenAlbum === albumKey;
    setCalOpenAlbum(isOpen ? null : albumKey);
    if (!isOpen) {
      const now = ym ? new Date(ym + "-01T00:00:00") : new Date();
      setCalYear(now.getFullYear());
      setCalMonth(now.getMonth() + 1);
      const fetcher =
        at === "THANKYOU"
          ? api.thankYouCardDates(
              now.getFullYear(),
              now.getMonth() + 1,
              machine,
            )
          : api.printingJobsDates(
              machine,
              at,
              now.getFullYear(),
              now.getMonth() + 1,
            );
      fetcher.then(setDotDays).catch(() => setDotDays({}));
    }
  }

  function calNav(machine, at, y, m) {
    setCalYear(y);
    setCalMonth(m);
    const fetcher =
      at === "THANKYOU"
        ? api.thankYouCardDates(y, m, machine)
        : api.printingJobsDates(machine, at, y, m);
    fetcher.then(setDotDays).catch(() => setDotDays({}));
  }

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "#a8a5a5",
              border: "1px solid #8f8c8c",
              borderRadius: 12,
              padding: "14px 16px",
              marginBottom: 16,
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 800, color: "#111" }}>
            Printing Section - By Machine
          </div>
          <div style={{ fontSize: 11, color: "#444" }}>
            tap a machine, then an album type
          </div>
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "20px 0",
            color: "#333",
            fontSize: 13,
          }}
        >
          LOADING…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {PRINTING_MACHINES.map((m) => {
            const isMOpen = expandedMachine === m.key;
            const dailyTotal = m.albumTypes
              .filter((at) => at !== "REBIND")
              .reduce((s, at) => s + (data.daily[at]?.machines[m.key] || 0), 0);
            const monthlyTotal = m.albumTypes
              .filter((at) => at !== "REBIND")
              .reduce(
                (s, at) => s + (data.monthly[at]?.machines[m.key] || 0),
                0,
              );

            return (
              <div
                key={m.key}
                style={{
                  background: "#e6e6e6",
                  borderLeft: "4px solid #111",
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={() => toggleMachine(m.key)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "14px 18px",
                    background: "transparent",
                    textAlign: "left",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <ChevronDown
                      size={16}
                      style={{
                        color: "#444",
                        transition: "transform .2s ease",
                        transform: isMOpen ? "rotate(180deg)" : "rotate(0deg)",
                      }}
                    />
                    <span
                      style={{ fontSize: 15, fontWeight: 800, color: "#111" }}
                    >
                      {m.label}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 20 }}>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#333",
                          letterSpacing: ".08em",
                        }}
                      >
                        Today
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: "#3c24a5",
                        }}
                      >
                        {dailyTotal}
                      </div>
                    </div>
                    <div style={{ width: 1, background: "#bbb" }} />
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#333",
                          letterSpacing: ".08em",
                        }}
                      >
                        Monthly
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: "#2ECC71",
                        }}
                      >
                        {monthlyTotal}
                      </div>
                    </div>
                  </div>
                </button>

                {isMOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 14px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    {m.albumTypes.map((at) => {
                      const albumKey = `${m.key}-${at}`;
                      const isAOpen = expandedAlbum === albumKey;
                      const d = data.daily[at]?.machines[m.key] || 0;
                      const mo = data.monthly[at]?.machines[m.key] || 0;
                      const selDate = dateByAlbum[albumKey] ?? null;
                      const page = pageByAlbum[albumKey] ?? 1;
                      const result =
                        jobsCache[cacheKeyFor(m.key, at, selDate, page)];
                      const isCalOpen = calOpenAlbum === albumKey;

                      let dayLabel = "TODAY";
                      let dayValue = d;
                      let monthLabel = "MONTHLY";
                      let monthValue = mo;

                      if (selDate) {
                        const dObj = new Date(selDate + "T00:00:00");
                        dayLabel = dObj
                          .toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                          })
                          .toUpperCase();
                        monthLabel = dObj
                          .toLocaleDateString("en-GB", { month: "long" })
                          .toUpperCase();
                        dayValue =
                          result && result !== "loading" && result !== "error"
                            ? result.total
                            : "…";
                        monthValue = selectedMonthTotals[albumKey] ?? "…";
                      }

                      return (
                        <div
                          key={at}
                          style={{
                            background: "#f2f2f2",
                            border: "1px solid #ccc",
                            borderRadius: 6,
                            overflow: "hidden",
                          }}
                        >
                          <button
                            onClick={() => openAlbum(albumKey, m.key, at)}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "10px 14px",
                              background: "transparent",
                              textAlign: "left",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                              }}
                            >
                              <ChevronDown
                                size={13}
                                style={{
                                  color: "#555",
                                  transition: "transform .2s ease",
                                  transform: isAOpen
                                    ? "rotate(180deg)"
                                    : "rotate(0deg)",
                                }}
                              />
                              <span
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: "#111",
                                }}
                              >
                                {ALBUM_TYPE_LABELS[at]}
                              </span>
                            </div>
                            <div style={{ display: "flex", gap: 16 }}>
                              <div style={{ textAlign: "right" }}>
                                <div
                                  style={{
                                    fontSize: 9,
                                    color: "#555",
                                    letterSpacing: ".1em",
                                  }}
                                >
                                  {dayLabel}
                                </div>
                                <div
                                  style={{
                                    fontSize: 15,
                                    fontWeight: 800,
                                    color: "#3c24a5",
                                  }}
                                >
                                  {dayValue}
                                </div>
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <div
                                  style={{
                                    fontSize: 9,
                                    color: "#555",
                                    letterSpacing: ".1em",
                                  }}
                                >
                                  {monthLabel}
                                </div>
                                <div
                                  style={{
                                    fontSize: 15,
                                    fontWeight: 800,
                                    color: "#2ECC71",
                                  }}
                                >
                                  {monthValue}
                                </div>
                              </div>
                            </div>
                          </button>

                          {isAOpen && (
                            <div
                              className="si"
                              style={{
                                padding: "0 14px 12px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 10,
                              }}
                            >
                              {/* ── Date controls ── */}
                              <div
                                style={{
                                  display: "flex",
                                  gap: 6,
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                }}
                              >
                                <button
                                  onClick={() =>
                                    selectThisMonth(albumKey, m.key, at)
                                  }
                                  style={{
                                    padding: "5px 12px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    borderRadius: 4,
                                    background: !selDate ? "#2ECC71" : "#ddd",
                                    color: !selDate ? "#fff" : "#333",
                                  }}
                                >
                                  This Month
                                </button>

                                <button
                                  onClick={() =>
                                    openCalendar(albumKey, m.key, at)
                                  }
                                  style={{
                                    padding: "5px 12px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    borderRadius: 4,
                                    background: selDate ? "#3c24a5" : "#ddd",
                                    color: selDate ? "#fff" : "#333",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                  }}
                                >
                                  <Calendar size={12} />
                                  {selDate
                                    ? new Date(
                                        selDate + "T00:00:00",
                                      ).toLocaleDateString("en-GB", {
                                        day: "2-digit",
                                        month: "short",
                                      })
                                    : "Pick a day"}
                                </button>
                              </div>

                              {isCalOpen && (
                                <div style={{ width: "100%", maxWidth: 260 }}>
                                  <EntryCalendar
                                    year={calYear}
                                    month={calMonth}
                                    onYearMonth={(y, mo2) =>
                                      calNav(m.key, at, y, mo2)
                                    }
                                    dotDays={dotDays}
                                    selectedDate={selDate || ""}
                                    onSelect={(dt) =>
                                      selectDate(albumKey, m.key, at, dt)
                                    }
                                    accent="#3c24a5"
                                  />
                                </div>
                              )}

                              {/* ── Job list ── */}
                              {result === "loading" && (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: "#555",
                                    padding: "6px 0",
                                  }}
                                >
                                  Loading…
                                </div>
                              )}
                              {result === "error" && (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: "#b91c1c",
                                    padding: "6px 0",
                                  }}
                                >
                                  Failed to load jobs.
                                </div>
                              )}
                              {result &&
                                result !== "loading" &&
                                result !== "error" && (
                                  <>
                                    {result.jobs.length === 0 ? (
                                      <div
                                        style={{
                                          fontSize: 12,
                                          color: "#555",
                                          padding: "6px 0",
                                        }}
                                      >
                                        No jobs found.
                                      </div>
                                    ) : (
                                      <div
                                        style={{
                                          display: "flex",
                                          flexDirection: "column",
                                          gap: 4,
                                          maxHeight: 260,
                                          overflowY: "auto",
                                        }}
                                      >
                                        {result.jobs.map((j, i) => (
                                          <div
                                            key={i}
                                            style={{
                                              display: "flex",
                                              justifyContent: "space-between",
                                              alignItems: "center",
                                              background: "#fff",
                                              border: "1px solid #ddd",
                                              borderRadius: 4,
                                              padding: "6px 10px",
                                            }}
                                          >
                                            <span
                                              style={{
                                                fontSize: 12,
                                                fontWeight: 700,
                                                color: "#111",
                                              }}
                                            >
                                              {j.job_no}
                                            </span>
                                            <span
                                              style={{
                                                fontSize: 12,
                                                color: "#333",
                                              }}
                                            >
                                              {j.customer}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {result.pages > 1 && (
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          gap: 8,
                                          marginTop: 4,
                                        }}
                                      >
                                        <button
                                          onClick={() =>
                                            changePage(
                                              albumKey,
                                              m.key,
                                              at,
                                              Math.max(1, page - 1),
                                            )
                                          }
                                          disabled={page === 1}
                                          style={{
                                            padding: "4px 10px",
                                            background: "#ddd",
                                            color: "#333",
                                            borderRadius: 4,
                                            fontSize: 11,
                                            fontWeight: 700,
                                          }}
                                        >
                                          ◀ Prev
                                        </button>
                                        <span
                                          style={{
                                            fontSize: 11,
                                            color: "#333",
                                          }}
                                        >
                                          {page} / {result.pages}
                                        </span>
                                        <button
                                          onClick={() =>
                                            changePage(
                                              albumKey,
                                              m.key,
                                              at,
                                              Math.min(result.pages, page + 1),
                                            )
                                          }
                                          disabled={page === result.pages}
                                          style={{
                                            padding: "4px 10px",
                                            background: "#ddd",
                                            color: "#333",
                                            borderRadius: 4,
                                            fontSize: 11,
                                            fontWeight: 700,
                                          }}
                                        >
                                          Next ▶
                                        </button>
                                      </div>
                                    )}
                                  </>
                                )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {m.hasThankYou &&
                      (() => {
                        const at = "THANKYOU";
                        const albumKey = `${m.key}-${at}`;
                        const isAOpen = expandedAlbum === albumKey;
                        const d = tycData?.daily?.[m.key]?.entries || 0;
                        const mo = tycData?.monthly?.[m.key]?.entries || 0;
                        const selDate = dateByAlbum[albumKey] ?? null;
                        const page = pageByAlbum[albumKey] ?? 1;
                        const result =
                          jobsCache[cacheKeyFor(m.key, at, selDate, page)];
                        const isCalOpen = calOpenAlbum === albumKey;
                        const jobList =
                          result && result !== "loading" && result !== "error"
                            ? result.jobs || result.cards || []
                            : [];

                        return (
                          <div
                            key="THANKYOU"
                            style={{
                              background: "#f2f2f2",
                              border: "1px solid #ddd",
                              borderRadius: 6,
                              overflow: "hidden",
                            }}
                          >
                            <button
                              onClick={() => openAlbum(albumKey, m.key, at)}
                              style={{
                                width: "100%",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                padding: "10px 14px",
                                background: "transparent",
                                textAlign: "left",
                                flexWrap: "wrap",
                                gap: 8,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                }}
                              >
                                <ChevronDown
                                  size={13}
                                  style={{
                                    color: "#7a4e00",
                                    transition: "transform .2s ease",
                                    transform: isAOpen
                                      ? "rotate(180deg)"
                                      : "rotate(0deg)",
                                  }}
                                />
                                <span
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 700,
                                    color: "#020202",
                                  }}
                                >
                                  Thank You Cards
                                </span>
                              </div>
                              <div style={{ display: "flex", gap: 16 }}>
                                <div style={{ textAlign: "right" }}>
                                  <div
                                    style={{
                                      fontSize: 9,
                                      color: "#060606",
                                      letterSpacing: ".1em",
                                    }}
                                  >
                                    TODAY
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 15,
                                      fontWeight: 800,
                                      color: "#3c24a5",
                                    }}
                                  >
                                    {d}
                                  </div>
                                </div>
                                <div style={{ textAlign: "right" }}>
                                  <div
                                    style={{
                                      fontSize: 9,
                                      color: "#040403",
                                      letterSpacing: ".1em",
                                    }}
                                  >
                                    MONTHLY
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 15,
                                      fontWeight: 800,
                                      color: "#2ECC71",
                                    }}
                                  >
                                    {mo}
                                  </div>
                                </div>
                              </div>
                            </button>

                            {isAOpen && (
                              <div
                                className="si"
                                style={{
                                  padding: "0 14px 12px",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 10,
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    gap: 6,
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <button
                                    onClick={() =>
                                      selectThisMonth(albumKey, m.key, at)
                                    }
                                    style={{
                                      padding: "5px 12px",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      borderRadius: 4,
                                      background: !selDate ? "#2ECC71" : "#ddd",
                                      color: !selDate ? "#fff" : "#333",
                                    }}
                                  >
                                    This Month
                                  </button>
                                  <button
                                    onClick={() =>
                                      openCalendar(albumKey, m.key, at)
                                    }
                                    style={{
                                      padding: "5px 12px",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      borderRadius: 4,
                                      background: selDate ? "#3c24a5" : "#ddd",
                                      color: selDate ? "#fff" : "#333",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <Calendar size={12} />{" "}
                                    {selDate
                                      ? new Date(
                                          selDate + "T00:00:00",
                                        ).toLocaleDateString("en-GB", {
                                          day: "2-digit",
                                          month: "short",
                                        })
                                      : "Pick a day"}
                                  </button>
                                </div>

                                {isCalOpen && (
                                  <div style={{ width: "100%", maxWidth: 260 }}>
                                    <EntryCalendar
                                      year={calYear}
                                      month={calMonth}
                                      onYearMonth={(y, mo2) =>
                                        calNav(m.key, at, y, mo2)
                                      }
                                      dotDays={dotDays}
                                      selectedDate={selDate || ""}
                                      onSelect={(dt) =>
                                        selectDate(albumKey, m.key, at, dt)
                                      }
                                      accent="#3c24a5"
                                    />
                                  </div>
                                )}

                                {result === "loading" && (
                                  <div
                                    style={{
                                      fontSize: 12,
                                      color: "#555",
                                      padding: "6px 0",
                                    }}
                                  >
                                    Loading…
                                  </div>
                                )}
                                {result === "error" && (
                                  <div
                                    style={{
                                      fontSize: 12,
                                      color: "#b91c1c",
                                      padding: "6px 0",
                                    }}
                                  >
                                    Failed to load.
                                  </div>
                                )}
                                {result &&
                                  result !== "loading" &&
                                  result !== "error" && (
                                    <>
                                      <div
                                        style={{
                                          fontSize: 20,
                                          color: "#3c24a5",
                                        }}
                                      >
                                        {result.total} card
                                        {result.total !== 1 ? "s" : ""}{" "}
                                        {selDate
                                          ? `on ${selDate}`
                                          : "this month"}
                                      </div>
                                      {jobList.length === 0 ? (
                                        <div
                                          style={{
                                            fontSize: 12,
                                            color: "#555",
                                            padding: "6px 0",
                                          }}
                                        >
                                          No thank you cards found.
                                        </div>
                                      ) : (
                                        <div
                                          style={{
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 4,
                                            maxHeight: 260,
                                            overflowY: "auto",
                                          }}
                                        >
                                          {jobList.map((c, i) => (
                                            <div
                                              key={i}
                                              style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                background: "#fff",
                                                border: "1px solid #ddd",
                                                borderRadius: 4,
                                                padding: "6px 10px",
                                              }}
                                            >
                                              <span
                                                style={{
                                                  fontSize: 12,
                                                  fontWeight: 700,
                                                  color: "#111",
                                                }}
                                              >
                                                {c.customer}
                                              </span>
                                              <span
                                                style={{
                                                  fontSize: 12,
                                                  color: "#333",
                                                }}
                                              >
                                                ×{c.quantity} · Rs.
                                                {c.total_price}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {result.pages > 1 && (
                                        <div
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: 8,
                                            marginTop: 4,
                                          }}
                                        >
                                          <button
                                            onClick={() =>
                                              changePage(
                                                albumKey,
                                                m.key,
                                                at,
                                                Math.max(1, page - 1),
                                              )
                                            }
                                            disabled={page === 1}
                                            style={{
                                              padding: "4px 10px",
                                              background: "#ddd",
                                              color: "#333",
                                              borderRadius: 4,
                                              fontSize: 11,
                                              fontWeight: 700,
                                            }}
                                          >
                                            ◀ Prev
                                          </button>
                                          <span
                                            style={{
                                              fontSize: 11,
                                              color: "#333",
                                            }}
                                          >
                                            {page} / {result.pages}
                                          </span>
                                          <button
                                            onClick={() =>
                                              changePage(
                                                albumKey,
                                                m.key,
                                                at,
                                                Math.min(
                                                  result.pages,
                                                  page + 1,
                                                ),
                                              )
                                            }
                                            disabled={page === result.pages}
                                            style={{
                                              padding: "4px 10px",
                                              background: "#ddd",
                                              color: "#333",
                                              borderRadius: 4,
                                              fontSize: 11,
                                              fontWeight: 700,
                                            }}
                                          >
                                            Next ▶
                                          </button>
                                        </div>
                                      )}
                                    </>
                                  )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                )}
              </div>
            );
          })}

          {(() => {
            const albumKey = "ALL-THANKYOU";
            const machine = "";
            const at = "THANKYOU";
            const isOpen = expandedAlbum === albumKey;
            const todayStr = slDateStr(new Date());
            const selDate = dateByAlbum[albumKey] ?? todayStr;
            const page = pageByAlbum[albumKey] ?? 1;
            const result = jobsCache[cacheKeyFor(machine, at, selDate, page)];
            const isCalOpen = calOpenAlbum === albumKey;
            const jobList =
              result && result !== "loading" && result !== "error"
                ? result.cards || result.jobs || []
                : [];
            const dailyCount = tycStats?.daily?.count ?? 0;
            const monthlyCount = ym
              ? Object.values(tycData?.monthly || {}).reduce(
                  (s, x) => s + (x.entries || 0),
                  0,
                )
              : (tycStats?.monthly?.count ?? 0);

            function openAllThankYou() {
              if (expandedAlbum === albumKey) {
                setExpAlbum(null);
                setCalOpenAlbum(null);
                return;
              }
              setExpAlbum(albumKey);
              setCalOpenAlbum(null);
              const date = dateByAlbum[albumKey] ?? todayStr;
              if (dateByAlbum[albumKey] == null) {
                setDateByAlbum((d) => ({ ...d, [albumKey]: todayStr }));
              }
              loadJobs(machine, at, date, pageByAlbum[albumKey] ?? 1);
            }

            return (
              <div
                style={{
                  background: "#e6e6e6",
                  borderLeft: "4px solid #b8860b",
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={openAllThankYou}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "14px 18px",
                    background: "transparent",
                    textAlign: "left",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <ChevronDown
                      size={16}
                      style={{
                        color: "#444",
                        transition: "transform .2s ease",
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                      }}
                    />
                    <Gift size={16} color="#b8860b" />
                    <span
                      style={{ fontSize: 15, fontWeight: 800, color: "#111" }}
                    >
                      Thank You Cards
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 20 }}>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#333",
                          letterSpacing: ".08em",
                        }}
                      >
                        Today
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: "#3c24a5",
                        }}
                      >
                        {dailyCount}
                      </div>
                    </div>
                    <div style={{ width: 1, background: "#bbb" }} />
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#333",
                          letterSpacing: ".08em",
                        }}
                      >
                        Monthly
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: "#2ECC71",
                        }}
                      >
                        {monthlyCount}
                      </div>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 14px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        alignItems: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                        onClick={() => selectToday_TYC(albumKey, machine, at)}
                        style={{
                          padding: "5px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          borderRadius: 4,
                          background: selDate === todayStr ? "#2ECC71" : "#ddd",
                          color: selDate === todayStr ? "#fff" : "#333",
                        }}
                      >
                        Today
                      </button>

                      <button
                        onClick={() => openCalendar(albumKey, machine, at)}
                        style={{
                          padding: "5px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          borderRadius: 4,
                          background: selDate !== todayStr ? "#3c24a5" : "#ddd",
                          color: selDate !== todayStr ? "#fff" : "#333",
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <Calendar size={12} />
                        {selDate !== todayStr
                          ? new Date(selDate + "T00:00:00").toLocaleDateString(
                              "en-GB",
                              {
                                day: "2-digit",
                                month: "short",
                              },
                            )
                          : "Today"}
                      </button>
                    </div>

                    {isCalOpen && (
                      <div style={{ width: "100%", maxWidth: 260 }}>
                        <EntryCalendar
                          year={calYear}
                          month={calMonth}
                          onYearMonth={(y, mo2) => calNav(machine, at, y, mo2)}
                          dotDays={dotDays}
                          selectedDate={selDate || ""}
                          onSelect={(dt) =>
                            selectDate(albumKey, machine, at, dt)
                          }
                          accent="#3c24a5"
                        />
                      </div>
                    )}

                    {result === "loading" && (
                      <div
                        style={{
                          fontSize: 12,
                          color: "#555",
                          padding: "6px 0",
                        }}
                      >
                        Loading…
                      </div>
                    )}
                    {result === "error" && (
                      <div
                        style={{
                          fontSize: 12,
                          color: "#b91c1c",
                          padding: "6px 0",
                        }}
                      >
                        Failed to load.
                      </div>
                    )}
                    {result && result !== "loading" && result !== "error" && (
                      <>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            background: "#fff",
                            border: "1px solid #ccc",
                            borderLeft: "4px solid #b8860b",
                            borderRadius: 8,
                            padding: "10px 14px",
                          }}
                        >
                          <div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#333",
                              }}
                            >
                              {result.total} card{result.total !== 1 ? "s" : ""}{" "}
                              {selDate === todayStr ? "Today" : `on ${selDate}`}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: "#555",
                                marginTop: 2,
                              }}
                            >
                              Total Qty: {result.total_quantity ?? 0}
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div
                              style={{
                                fontSize: 9,
                                color: "#555",
                                letterSpacing: ".1em",
                              }}
                            >
                              TOTAL SOLD
                            </div>
                            <div
                              style={{
                                fontSize: 20,
                                fontWeight: 900,
                                color: "#b8860b",
                                lineHeight: 1,
                              }}
                            >
                              Rs. {result.total_value ?? 0}
                            </div>
                          </div>
                        </div>

                        {jobList.length === 0 ? (
                          <div
                            style={{
                              fontSize: 12,
                              color: "#555",
                              padding: "6px 0",
                            }}
                          >
                            No thank you cards found.
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                              maxHeight: 260,
                              overflowY: "auto",
                            }}
                          >
                            {jobList.map((c, i) => (
                              <button
                                key={c.id ?? i}
                                onClick={() => setViewCard(c)}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  width: "100%",
                                  background: "#fff",
                                  border: "1px solid #ddd",
                                  borderRadius: 4,
                                  padding: "6px 10px",
                                  textAlign: "left",
                                  cursor: "pointer",
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: "#111",
                                  }}
                                >
                                  {c.job_no ? `${c.job_no} · ` : ""}
                                  {c.customer}
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 500,
                                      color: "#666",
                                      marginLeft: 6,
                                    }}
                                  >
                                    (
                                    {{
                                      GREEN_2: "Green II",
                                      GREEN_3: "Green III",
                                      GREEN_3_NEW: "Green IV",
                                    }[c.machine] || c.machine}
                                    )
                                  </span>
                                </span>
                                <span style={{ fontSize: 12, color: "#333" }}>
                                  ×{c.quantity} · Rs.{c.total_price}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {result.pages > 1 && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 8,
                              marginTop: 4,
                            }}
                          >
                            <button
                              onClick={() =>
                                changePage(
                                  albumKey,
                                  machine,
                                  at,
                                  Math.max(1, page - 1),
                                )
                              }
                              disabled={page === 1}
                              style={{
                                padding: "4px 10px",
                                background: "#ddd",
                                color: "#333",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              ◀ Prev
                            </button>
                            <span style={{ fontSize: 11, color: "#333" }}>
                              {page} / {result.pages}
                            </span>
                            <button
                              onClick={() =>
                                changePage(
                                  albumKey,
                                  machine,
                                  at,
                                  Math.min(result.pages, page + 1),
                                )
                              }
                              disabled={page === result.pages}
                              style={{
                                padding: "4px 10px",
                                background: "#ddd",
                                color: "#333",
                                borderRadius: 4,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              Next ▶
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {viewCard && (
        <ThankYouCardViewModal
          card={viewCard}
          onClose={() => setViewCard(null)}
        />
      )}
    </div>
  );
}



function DamageSummaryPanel({ hideHeader = false }) {
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(null); // "PRINTING" | "LAMINATING" | "BINDING" | null
  const isMobile = useIsMobile();
  useEffect(() => {
    const load = () =>
      api
        .damageStats()
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
      const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, []);

  const rows = [
    { key: "PRINTING", label: "Printing", accent: "var(--blue)" },
    { key: "LAMINATING", label: "Laminating", accent: "var(--cyan)" },
    { key: "BINDING", label: "Binding", accent: "var(--green)" },
  ];

  const SIZE_ORDER = ["9x13", "10x16", "12x16", "13x19"];

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              gridColumn: isMobile ? "1" : "1 / -1",
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Paper Damage Summary
          </span>
          <button
            onClick={() => navigate("/damages")}
            style={{
              padding: "5px 12px",
              fontSize: 11,
              fontWeight: 700,
              borderRadius: 5,
              background: "var(--bg3)",
              color: "var(--red)",
              border: "1px solid var(--red)",
            }}
          >
            View All →
          </button>
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 13,
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}
          >
            <div
              style={{
                background: "var(--bg2)",
                border: "1px solid var(--red)33",
                borderTop: "3px solid var(--red)",
                borderRadius: 8,
                padding: "14px 16px",
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-pri)",
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Today's Loss
              </div>
              <div
                style={{
                  fontFamily: "var(--fd)",
                  fontSize: isMobile ? 26 : 32,
                  fontWeight: 900,
                  color: "var(--red)",
                }}
              >
                Rs. {data.daily.total_value}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-pri)" }}>
                {data.daily.total_quantity} sheets
              </div>
            </div>
            <div
              style={{
                background: "var(--bg2)",
                border: "1px solid var(--amber)33",
                borderTop: "3px solid var(--amber)",
                borderRadius: 8,
                padding: "14px 16px",
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-pri)",
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Monthly Loss
              </div>
              <div
                style={{
                  fontFamily: "var(--fd)",
                  fontSize: isMobile ? 26 : 32,
                  fontWeight: 900,
                  color: "var(--amber)",
                }}
              >
                Rs. {data.monthly.total_value}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-pri)" }}>
                {data.monthly.total_quantity} sheets
              </div>
            </div>
          </div>

          <div
            style={{
              fontSize: 10,
              color: "var(--text-dim)",
              letterSpacing: ".08em",
              marginTop: 2,
            }}
          >
            tap a department for paper size breakdown
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {rows.map((r) => {
              const monthly = data.monthly.by_department[r.key] || {
                quantity: 0,
                value: 0,
                by_size: {},
              };
              const daily = data.daily.by_department[r.key] || {
                quantity: 0,
                value: 0,
                by_size: {},
              };
              const isOpen = expanded === r.key;
              const sizeKeys = [
                ...new Set([
                  ...Object.keys(monthly.by_size),
                  ...Object.keys(daily.by_size),
                ]),
              ].sort((a, b) => {
                const ia = SIZE_ORDER.indexOf(a),
                  ib = SIZE_ORDER.indexOf(b);
                return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
              });

              return (
                <div
                  key={r.key}
                  style={{
                    background: "var(--surface-sunken)",
                    border: "1px solid var(--border-strong)",
                    borderLeft: `4px solid ${r.accent}`,
                    borderRadius: 6,
                    overflow: "hidden",
                  }}
                >
                  <button
                    onClick={() => setExpanded(isOpen ? null : r.key)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      background: "transparent",
                      textAlign: "left",
                      flexWrap: "wrap",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 6 }}
                    >
                      <ChevronDown
                        size={14}
                        style={{
                          color: "var(--text-dim)",
                          transition: "transform .2s ease",
                          transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: r.accent,
                          textTransform: "uppercase",
                          letterSpacing: ".06em",
                        }}
                      >
                        {r.label}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: "var(--text-pri)",
                      }}
                    >
                      Rs. {monthly.value}{" "}
                      <span
                        style={{
                          fontSize: 12,
                          color: "var(--text-pri)",
                          fontWeight: 600,
                          letterSpacing: "0.1em",
                        }}
                      >
                        ({monthly.quantity}{" "}
                        {monthly.quantity !== 1 ? "items/sheets" : "item/sheet"}
                        )
                      </span>
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      className="si"
                      style={{
                        padding: "0 12px 10px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      {sizeKeys.length === 0 ? (
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--text-dim)",
                            padding: "4px 0",
                          }}
                        >
                          No damage recorded for this department.
                        </div>
                      ) : (
                        sizeKeys.map((size) => {
                          const mSize = monthly.by_size[size] || {
                            quantity: 0,
                            value: 0,
                          };
                          const dSize = daily.by_size[size] || {
                            quantity: 0,
                            value: 0,
                          };
                          const isOther = size === "OTHER";
                          const unit = isOther ? "item" : "sh";
                          const displayLabel = isOther ? "Other Items" : size;

                          return (
                            <div
                              key={size}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                background: isOther
                                  ? "var(--warn-bg)"
                                  : "var(--bg2)", // distinguish visually
                                border: `1px solid ${isOther ? "var(--warn-border)" : "var(--border)"}`,
                                borderRadius: 6,
                                padding: "7px 12px",
                                marginLeft: isMobile ? 0 : 20,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: isOther
                                    ? "var(--warn-text)"
                                    : "var(--text-sec)",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 5,
                                }}
                              >
                                {isOther && "⚠ "}
                                {displayLabel}
                              </span>
                              <div style={{ display: "flex", gap: 16 }}>
                                <div style={{ textAlign: "right" }}>
                                  <div
                                    style={{
                                      fontSize: 9,
                                      color: "var(--text-dim)",
                                      letterSpacing: ".12em",
                                    }}
                                  >
                                    TODAY
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 13,
                                      fontWeight: 700,
                                      color: "var(--text-pri)",
                                    }}
                                  >
                                    {dSize.quantity} {unit}
                                    {dSize.quantity !== 1 ? "s" : ""} · Rs.
                                    {dSize.value}
                                  </div>
                                </div>
                                <div style={{ textAlign: "right" }}>
                                  <div
                                    style={{
                                      fontSize: 9,
                                      color: "var(--text-dim)",
                                      letterSpacing: ".12em",
                                    }}
                                  >
                                    MONTHLY
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 13,
                                      fontWeight: 700,
                                      color: "var(--amber)",
                                    }}
                                  >
                                    {mSize.quantity} {unit}
                                    {mSize.quantity !== 1 ? "s" : ""} · Rs.
                                    {mSize.value}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function PaperStockSummaryPanel({ hideHeader = false }) {
  const [data, setData] = useState(null);
  const isMobile = useIsMobile();
  useEffect(() => {
    const load = () =>
      api
        .paperStockStats()
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
      const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              gridColumn: isMobile ? "1" : "1 / -1",
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Print - Paper Stock Summary
          </span>
          <button
            onClick={() => navigate("/papers")}
            style={{
              padding: "5px 12px",
              fontSize: 11,
              fontWeight: 700,
              borderRadius: 5,
              background: "var(--bg3)",
              color: "var(--blue)",
              border: "1px solid var(--blue)",
            }}
          >
            View All →
          </button>
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 13,
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
            gap: 10,
          }}
        >
          {PAPER_SIZES.map((size) => {
            const balance = data.balances[size] ?? 0;
            const used = data.monthly_used[size] ?? 0;
            const low = balance <= LOW_STOCK_THRESHOLD;
            return (
              <div
                key={size}
                className={low ? "blink" : ""}
                style={{
                  background: low
                    ? "var(--danger-bg)"
                    : "var(--surface-sunken)",
                  border: `1px solid ${low ? "var(--red)" : "var(--border-strong)"}`,
                  borderLeft: `4px solid ${low ? "var(--red)" : "var(--blue)"}`,
                  borderRadius: 8,
                  padding: "12px 14px",
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-pri)",
                    textTransform: "uppercase",
                    letterSpacing: ".06em",
                  }}
                >
                  {size}
                </div>
                <div
                  style={{
                    fontFamily: "var(--fd)",
                    fontSize: 24,
                    fontWeight: 900,
                    color: low ? "var(--red)" : "var(--text-pri)",
                    marginTop: 4,
                  }}
                >
                  {balance}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                  {fmtPackets(balance)} left
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-pri)",
                    marginTop: 3,
                  }}
                >
                  {used} used · {fmtPackets(used)} this month
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PaperUsageBreakdownPanel({ hideHeader = false }) {
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    const load = () =>
      apiFetch(`/api/stats/paper-usage-breakdown`)
        .then(setIfChanged(setData))
        .catch(() => {});
    load();
      const t = setInterval(() => !document.hidden && load(), 30000);
    return () => clearInterval(t);
  }, []);

  const TYPE_LABELS = {
    ok_pages: "OK Pages",
    print_damage: "Print Damage",
    accu_rp: "Accu RP",
    bind_rp: "Bind RP",
  };

  return (
    <div
      style={
        hideHeader
          ? {}
          : {
              background: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "14px 16px",
              gridColumn: isMobile ? "1" : "1 / -1",
            }
      }
    >
      {!hideHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--text-pri)",
              textShadow: "var(--title-shadow)",
            }}
          >
            Paper Usage Summary
          </span>
          <button
            onClick={() => navigate("/papers")}
            style={{
              padding: "5px 12px",
              fontSize: 11,
              fontWeight: 700,
              borderRadius: 5,
              background: "var(--bg3)",
              color: "var(--blue)",
              border: "1px solid var(--blue)",
            }}
          >
            View All →
          </button>
        </div>
      )}

      {!data ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 13,
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              fontSize: 10,
              color: "var(--text-dim)",
              letterSpacing: ".08em",
              marginBottom: 6,
            }}
          >
            tap a size for usage-type breakdown
          </div>
          {PAPER_SIZES.map((size) => {
            const d = data.daily[size] || {
              total: 0,
              ok_pages: 0,
              print_damage: 0,
              accu_rp: 0,
              bind_rp: 0,
            };
            const m = data.monthly[size] || {
              total: 0,
              ok_pages: 0,
              print_damage: 0,
              accu_rp: 0,
              bind_rp: 0,
            };
            const isOpen = expanded === size;

            return (
              <div
                key={size}
                style={{
                  background: "var(--surface-sunken)",
                  border: "1px solid var(--border-strong)",
                  borderLeft: "4px solid var(--blue)",
                  borderRadius: 6,
                  overflow: "hidden",
                }}
              >
                <button
                  onClick={() => setExpanded(isOpen ? null : size)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    background: "transparent",
                    textAlign: "left",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <ChevronDown
                      size={14}
                      style={{
                        color: "var(--text-dim)",
                        transition: "transform .2s ease",
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "var(--blue)",
                        letterSpacing: ".05em",
                      }}
                    >
                      {size}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 20 }}>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 10,
                          color: "var(--text-pri)",
                          letterSpacing: ".15em",
                          fontWeight: 700,
                        }}
                      >
                        TODAY
                      </div>
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: "#3c24a5",
                        }}
                      >
                        {d.total}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-dim)",
                          marginTop: 1,
                          fontWeight: 700,
                        }}
                      >
                        {fmtPackets(d.total)}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div
                        style={{
                          fontSize: 10,
                          color: "var(--text-pri)",
                          letterSpacing: ".15em",
                          fontWeight: 700,
                        }}
                      >
                        MONTHLY
                      </div>
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: "#2ECC71",
                        }}
                      >
                        {m.total}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-dim)",
                          marginTop: 1,
                          fontWeight: 700,
                        }}
                      >
                        {fmtPackets(m.total)}
                      </div>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className="si"
                    style={{
                      padding: "0 14px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    {Object.keys(TYPE_LABELS).map((tk) => (
                      <div
                        key={tk}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          background: "var(--bg2)",
                          border: "1px solid var(--border)",
                          borderRadius: 6,
                          padding: "7px 12px",
                          marginLeft: isMobile ? 0 : 20,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--text-sec)",
                          }}
                        >
                          {TYPE_LABELS[tk]}
                        </span>
                        <div style={{ display: "flex", gap: 16 }}>
                          <div style={{ textAlign: "right" }}>
                            <div
                              style={{
                                fontSize: 9,
                                color: "var(--text-dim)",
                                letterSpacing: ".12em",
                              }}
                            >
                              TODAY
                            </div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "var(--text-pri)",
                              }}
                            >
                              {d[tk]}
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div
                              style={{
                                fontSize: 9,
                                color: "var(--text-dim)",
                                letterSpacing: ".12em",
                              }}
                            >
                              MONTHLY
                            </div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 800,
                                color: "var(--amber)",
                              }}
                            >
                              {m[tk]}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PriorityWatchPanel({ active, stats }) {
  const isMobile = useIsMobile();
  const urgentCount = stats?.urgent_pending || 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {urgentCount > 0 && (
        <div
          className="pulse"
          style={{
            background: "var(--danger-bg)",
            border: "1px solid var(--red)",
            borderRadius: 8,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Flame size={18} color="#ff5100" />
          <span
            style={{
              fontFamily: "var(--fd)",
              fontWeight: 700,
              fontSize: isMobile ? 14 : 16,
              color: "var(--red)",
              letterSpacing: ".04em",
            }}
          >
            {urgentCount} URGENT JOB{urgentCount > 1 ? "S" : ""} IN PIPELINE
          </span>
        </div>
      )}
      <OverdueAlert active={active} />
      {urgentCount === 0 &&
        active.filter((j) => new Date(j.dele_date).getTime() < Date.now())
          .length === 0 && (
          <div
            style={{
              textAlign: "center",
              padding: "16px 0",
              color: "var(--text-dim)",
              fontSize: 13,
            }}
          >
            ✓ No urgent or overdue jobs right now.
          </div>
        )}
    </div>
  );
}

function FoldableSection({
  title,
  accent = "var(--amber)",
  badge,
  defaultOpen = false,
  children,
}) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  return (
    <div
      style={{
        background: "var(--card-bg)",
        border: "1px solid var(--border)",
        borderLeft: `4px solid ${accent}`,
        borderRadius: 10,
        overflow: "hidden",
        gridColumn: "1 / -1",
      }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 16px",
          background: "transparent",
          textAlign: "left",
          gap: 10,
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        <div
          style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
        >
          <ChevronDown
            size={16}
            style={{
              color: accent,
              transition: "transform .2s ease",
              flexShrink: 0,
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
            }}
          />
          <span
            style={{
              fontFamily: "var(--fd)",
              fontSize: 14,
              fontWeight: 1000,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: accent,
              textShadow: "var(--title-shadow)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title}
          </span>
        </div>
        {badge && (
          <div style={{ flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
            {badge}
          </div>
        )}
      </div>
      {open && (
        <div className="si" style={{ padding: "0 14px 14px" }}>
          {children}
        </div>
      )}
    </div>
  );
}

function DashboardPage() {
  const { toasts, add } = useToast();
  const [active, setActive] = useState([]);
  const [done, setDone] = useState([]);
  const [stats, setStats] = useState(null);
  const [tab, setTab] = useState("active");
  const isMobile = useIsMobile();

  // In DashboardPage, replace the reload function:
  const reload = useCallback(async () => {
    try {
      const [a, c, s] = await Promise.all([
        api.jobs(false),
        api.jobs(true),
        api.stats(),
      ]);

      const todayStr = slDateStr(new Date());
      const todayDone = c.filter((job) => {
        const completedAt = job.completed_at ?? job.updated_at;
        if (!completedAt) return false;
        return slDateStr(parseUTC(completedAt)) === todayStr;
      });

      setIfChanged(setActive)(a);
      setIfChanged(setDone)(todayDone);
      setIfChanged(setStats)(s);
    } catch {}
  }, []);

  usePolling(reload);

  async function del(job) {
    if (!window.confirm(`Delete job #${job.job_no}? This cannot be undone.`))
      return;
    try {
      await api.deleteJob(job.id);
      add(`Deleted #${job.job_no}`, "info");
      reload();
    } catch (err) {
      add(err.message, "error");
    }
  }

  const list = tab === "active" ? active : done;

  function Stat({ label, val, clr = "var(--text-pri)", sub }) {
    return (
      <div
        style={{
          background: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          padding: isMobile ? "12px 14px" : "14px 18px",
          textAlign: "center",
        }}
      >
        <div
          className="r-stat-num"
          style={{
            fontFamily: "var(--fd)",
            fontSize: isMobile ? 30 : 40,
            fontWeight: 900,
            color: clr,
            lineHeight: 1,
            textShadow: "var(--title-shadow)",
            minHeight: "1.2em",
          }}
        >
          {val ?? "-"}
        </div>
        <div
          style={{
            fontSize: isMobile ? 13 : 11,
            color: "var(--text-pri)",
            textTransform: "uppercase",
            letterSpacing: ".08em",
            marginTop: 4,
            fontWeight: 800,
          }}
        >
          {label}
        </div>
        {sub && !isMobile && (
          <div
            style={{
              fontSize: 11,
              color: "#dbd9d9",
              marginTop: 2,
              letterSpacing: ".08em",
            }}
          >
            {sub}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Shell title="PRODUCTION DASHBOARD" accent="var(--amber)">
        {/* Nav bar */}
        <div
          className="r-nav-bar"
          style={{
            margin: "-12px -12px 16px",
            borderBottom: "1px solid var(--border)",
            background: "var(--bg1)",
            display: "flex",
            alignItems: "center",
            overflowX: "auto",
            padding: "0 12px",
            gap: 2,
            height: 44,
            WebkitOverflowScrolling: "touch",
          }}
        >
          {VISIBLE_NAV_ITEMS.map((item) => {
            const isActive =
              item.path === "/"
                ? window.location.pathname === "/"
                : window.location.pathname === item.path;
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className="r-nav-btn"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "0 12px",
                  height: 44,
                  background: "transparent",
                  color: isActive ? item.accent : "var(--text-sec)",
                  border: "none",
                  borderBottom: isActive
                    ? `2px solid ${item.accent}`
                    : "2px solid transparent",
                  borderRadius: 0,
                  fontSize: isMobile ? 12 : 12,
                  fontWeight: isActive ? 800 : 600,
                  letterSpacing: ".05em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            marginBottom: 16,
          }}
        >
          <FoldableSection
            title="Department Totals"
            accent="var(--text-pri)"
            defaultOpen
          >
            <DeptTotalsPanel addToast={add} hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Printing Section - By Machine"
            accent="var(--text-pri)"
            defaultOpen
          >
            <PrintingMachineBreakdownPanel hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Returned Albums"
            accent="var(--red)"
            defaultOpen
          >
            <ReturnedAlbumsPanel />
          </FoldableSection>

          <FoldableSection
            title="Throughput - Today"
            accent="var(--text-pri)"
            defaultOpen
          >
            <ThroughputTicker done={done} hideHeader />
          </FoldableSection>

          <FoldableSection title="Operator Activity" accent="var(--text-pri)">
            <OperatorStatsPanel hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Paper Damage Summary"
            accent="var(--text-pri)"
            badge={
              <button
                onClick={() => navigate("/damages")}
                style={{
                  padding: "5px 12px",
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 5,
                  background: "var(--bg3)",
                  color: "var(--red)",
                  border: "1px solid var(--red)",
                }}
              >
                View All →
              </button>
            }
          >
            <DamageSummaryPanel hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Print - Paper Stock Summary"
            accent="var(--text-pri)"
            badge={
              <button
                onClick={() => navigate("/papers")}
                style={{
                  padding: "5px 12px",
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 5,
                  background: "var(--bg3)",
                  color: "var(--blue)",
                  border: "1px solid var(--blue)",
                }}
              >
                View All →
              </button>
            }
          >
            <PaperStockSummaryPanel hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Paper Usage Summary"
            accent="var(--text-pri)"
            badge={
              <button
                onClick={() => navigate("/papers")}
                style={{
                  padding: "5px 12px",
                  fontSize: 11,
                  fontWeight: 700,
                  borderRadius: 5,
                  background: "var(--bg3)",
                  color: "var(--blue)",
                  border: "1px solid var(--blue)",
                }}
              >
                View All →
              </button>
            }
          >
            <PaperUsageBreakdownPanel hideHeader />
          </FoldableSection>

          <FoldableSection title="Albums Produced" accent="var(--text-pri)">
            <AlbumCountPanel hideHeader />
          </FoldableSection>

          <FoldableSection title="Bottleneck Radar" accent="var(--text-pri)">
            <BottleneckRadar active={active} hideHeader />
          </FoldableSection>

          <FoldableSection title="Daily Progress" accent="var(--text-pri)">
            <DailyGoalRing active={active} done={done} hideHeader />
          </FoldableSection>

          <FoldableSection
            title="Priority Watch - Urgent & Overdue"
            accent="var(--text-pri)"
            badge={
              (stats?.urgent_pending > 0 ||
                active.some(
                  (j) => new Date(j.dele_date).getTime() < Date.now(),
                )) && (
                <span
                  className="blink"
                  style={{
                    fontSize: 30,
                    fontWeight: 900,
                    color: "var(--red)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: "100%",
                  }}
                >
                  .
                </span>
              )
            }
          >
            <PriorityWatchPanel active={active} stats={stats} />
          </FoldableSection>
        </div>

        {/* Tab bar */}
        <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
          {[
            ["active", "Active"],
            ["done", "Completed (24h)"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              style={{
                padding: isMobile ? "8px 12px" : "7px 18px",
                fontSize: isMobile ? 14 : 13,
                fontWeight: 700,
                letterSpacing: ".04em",
                borderRadius: 4,
                background: tab === k ? "var(--amber)" : "var(--bg2)",
                color: tab === k ? "var(--bg0)" : "var(--text-sec)",
                border: `1px solid ${tab === k ? "var(--amber)" : "var(--border)"}`,
                flex: isMobile ? 1 : "unset",
              }}
            >
              {lbl} ({k === "active" ? active.length : done.length})
            </button>
          ))}
        </div>

        {/* Job list */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {list.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "48px 0",
                color: "var(--text-dim)",
                fontFamily: "var(--fd)",
                fontSize: isMobile ? 14 : 18,
                letterSpacing: ".04em",
              }}
            >
              {tab === "active"
                ? "✓ NO ACTIVE JOBS"
                : "NO RECENTLY COMPLETED JOBS"}
            </div>
          ) : (
            list.map((job) => (
              <div key={job.id} style={{ position: "relative" }}>
                <JobCardFull
                  job={job}
                  showExpiry={tab === "done"}
                  addToast={add}
                />
                {!IS_SUPERVISOR && (
                  <button
                    onClick={() => del(job)}
                    title="Delete"
                    style={{
                      position: "absolute",
                      top: 12,
                      right: 12,
                      background: "var(--overlay)",
                      color: "var(--red)",
                      fontSize: 13,
                      padding: "4px 9px",
                      borderRadius: 4,
                      border: "1px solid var(--border)",
                      minHeight: "unset",
                    }}
                  >
                    <SquareX size={13} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </Shell>
      {!IS_SUPERVISOR && <ChatWidget myDept="ADMIN" addToast={add} />}
      <ToastStack toasts={toasts} />
    </>
  );
}

function HistoryList({
  data,
  loading,
  search,
  selectedDate,
  fmtDate,
  fmtTime,
  setPrintJob,
  page,
  setPage,
  addToast,
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {loading && (
        <div
          style={{
            textAlign: "center",
            padding: "40px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            letterSpacing: ".08em",
          }}
        >
          LOADING…
        </div>
      )}
      {!loading && data?.jobs?.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "60px 0",
            color: "var(--text-dim)",
            fontFamily: "var(--fd)",
            fontSize: 14,
            letterSpacing: ".06em",
          }}
        >
          NO COMPLETED JOBS{" "}
          {search
            ? "MATCHING SEARCH"
            : `ON ${fmtDate(selectedDate + "T00:00:00")}`}
        </div>
      )}
      {!loading &&
        data?.jobs?.map((job) => (
          <HistoryCard
            key={job.id}
            job={job}
            fmtDate={fmtDate}
            fmtTime={fmtTime}
            onPrint={() => setPrintJob(job)}
            addToast={addToast}
          />
        ))}

      {data && data.pages > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            marginTop: 8,
          }}
        >
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            style={{
              padding: "7px 14px",
              background: "var(--bg2)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            ◀ Prev
          </button>
          <span
            style={{
              fontSize: 13,
              color: "var(--text-dim)",
              fontFamily: "var(--fm)",
            }}
          >
            {page} / {data.pages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
            disabled={page === data.pages}
            style={{
              padding: "7px 14px",
              background: "var(--bg2)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            Next ▶
          </button>
        </div>
      )}
    </div>
  );
}

// ── Customer monthly report (inside History page) ────────────────────
function CustomerMonthReport({ addToast }) {
  const isMobile = useIsMobile();
  const accent = "var(--cyan)";
  const [names, setNames] = useState([]);
  const [customer, setCustomer] = useState("");
  const [ym, setYm] = useState(() => slDateStr(new Date()).slice(0, 7));
  const [basis, setBasis] = useState("PRINTED");
  const [exact, setExact] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [viewJob, setViewJob] = useState(null);

  useEffect(() => {
    api
      .historyCustomers()
      .then((d) => setNames(d.names || []))
      .catch(() => {});
  }, []);

  async function run(e) {
    e?.preventDefault();
    if (!customer.trim() || !ym) return;
    setLoading(true);
    try {
      setData(await api.customerMonth(customer.trim(), ym, basis, exact));
    } catch (err) {
      addToast?.(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function openJob(id) {
    try {
      setViewJob(await api.getJob(id));
    } catch (err) {
      addToast?.(err.message, "error");
    }
  }

  const fmtD = (iso) =>
    iso
      ? parseUTC(iso).toLocaleDateString("en-US", {
          month: "2-digit",
          day: "2-digit",
          year: "numeric",
          timeZone: SL_TZ,
        })
      : "—";

  const monthTitle = ym
    ? new Date(ym + "-01T00:00:00").toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      })
    : "";

  const BASIS = [
    ["PRINTED", "Printed date"],
    ["ENTERED", "Entered date"],
    ["COMPLETED", "Completed date"],
  ];
  const TYPE_COLORS = { NORMAL: "#16a34a", STORY: "#7c3aed", REBIND: "#0ea5e9" };

  const th = {
    textAlign: "left",
    padding: "8px 10px",
    fontSize: 11,
    letterSpacing: ".08em",
    textTransform: "uppercase",
    color: "var(--text-dim)",
    borderBottom: "1px solid var(--border)",
    borderRight: "1px solid var(--border)",
    whiteSpace: "nowrap",
  };
  const td = {
    padding: "8px 10px",
    fontSize: 13,
    fontWeight: 700,
    color: "var(--text-pri)",
    borderRight: "1px solid var(--border)",
    whiteSpace: "nowrap",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Sec title="Customer Monthly Report" accent="var(--cyan)">
        <form
          onSubmit={run}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div className="r-grid-3">
            <div>
              <label>Customer / Studio *</label>
              <input
                list="hist-customer-list"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="e.g. YASITH WIJESURIYA"
              />
              <datalist id="hist-customer-list">
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div>
              <label>Month *</label>
              <input
                type="month"
                value={ym}
                max={slDateStr(new Date()).slice(0, 7)}
                onChange={(e) => setYm(e.target.value)}
              />
            </div>
            <div>
              <label>Count by</label>
              <select value={basis} onChange={(e) => setBasis(e.target.value)}>
                {BASIS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={exact}
              onChange={(e) => setExact(e.target.checked)}
              style={{ width: 16, height: 16, margin: 0 }}
            />
            Exact name match only (untick to find all names that contain the
            text)
          </label>

          <button
            type="submit"
            disabled={loading || !customer.trim()}
            style={{
              padding: "12px 0",
              background:
                loading || !customer.trim() ? "var(--bg3)" : "var(--cyan)",
              color: loading || !customer.trim() ? "var(--text-dim)" : "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Search size={16} /> {loading ? "Searching…" : "Show Report"}
          </button>
        </form>
      </Sec>

      {data && (
        <>
          {/* Summary */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
              gap: 10,
            }}
          >
            <div
              style={{
                background: "var(--bg2)",
                border: "1px solid var(--border)",
                borderTop: `3px solid ${accent}`,
                borderRadius: 8,
                padding: "12px 14px",
                gridColumn: isMobile ? "1 / -1" : "auto",
              }}
            >
              <div style={{ fontSize: 10, color: "var(--text-dim)", letterSpacing: ".08em" }}>
                TOTAL · {monthTitle.toUpperCase()}
              </div>
              <div
                style={{
                  fontFamily: "var(--fd)",
                  fontSize: 34,
                  fontWeight: 900,
                  color: "var(--cyan)",
                  lineHeight: 1.1,
                }}
              >
                {data.total}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {data.total_excl_rebind} without rebind
              </div>
            </div>
            {Object.entries(data.by_type).map(([k, v]) => (
              <div
                key={k}
                style={{
                  background: "var(--bg2)",
                  border: "1px solid var(--border)",
                  borderTop: `3px solid ${TYPE_COLORS[k]}`,
                  borderRadius: 8,
                  padding: "12px 14px",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    color: TYPE_COLORS[k],
                    fontWeight: 800,
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                  }}
                >
                  {ALBUM_TYPE_LABELS[k]}
                </div>
                <div
                  style={{
                    fontFamily: "var(--fd)",
                    fontSize: 28,
                    fontWeight: 900,
                    color: "var(--text-pri)",
                  }}
                >
                  {v}
                </div>
              </div>
            ))}
          </div>

          {/* When the text matched more than one customer */}
          {data.by_customer.length > 1 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {data.by_customer.map((c) => (
                <button
                  key={c.customer}
                  type="button"
                  onClick={() => {
                    setCustomer(c.customer);
                    setExact(true);
                    api
                      .customerMonth(c.customer, ym, basis, true)
                      .then(setData)
                      .catch((err) => addToast?.(err.message, "error"));
                  }}
                  style={{
                    padding: "5px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 20,
                    background: "var(--bg3)",
                    color: "var(--text-pri)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {c.customer} · {c.count}
                </button>
              ))}
            </div>
          )}

          {/* Table (like the accounting list) */}
          <div
            style={{
              background: "var(--bg2)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              overflowX: "auto",
            }}
          >
            {data.items.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "30px 0",
                  color: "var(--text-dim)",
                }}
              >
                No albums found for “{data.customer}” in {monthTitle}.
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>Date</th>
                    <th style={th}>Type</th>
                    <th style={th}>Job No</th>
                    <th style={th}>Customer</th>
                    <th style={th}>Couple / Memo</th>
                    <th style={{ ...th, borderRight: "none" }}>Size · Pages</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((it) => (
                    <tr
                      key={it.id}
                      onClick={() => openJob(it.id)}
                      style={{
                        cursor: "pointer",
                        borderBottom: "1px solid var(--border)",
                      }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.background = "var(--bg3)")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.background = "transparent")
                      }
                    >
                      <td style={td}>{fmtD(it.date)}</td>
                      <td style={{ ...td, color: TYPE_COLORS[it.album_type] }}>
                        {it.album_type === "NORMAL"
                          ? "MAGAZINE"
                          : it.album_type}
                      </td>
                      <td style={{ ...td, color: "var(--amber)" }}>
                        {it.job_no}
                      </td>
                      <td style={td}>{it.customer}</td>
                      <td style={td}>{it.couple_name || "—"}</td>
                      <td style={{ ...td, borderRight: "none", fontWeight: 600 }}>
                        {it.print_size || "-"} · {it.print_pages || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
    </div>
  );
}


// ── History page ──────────────────────────────────────────────────────────────
function HistoryPage() {
  const { toasts, add } = useToast();
  const isMobile = useIsMobile();

  const today = slDateStr(new Date());
  const [mode, setMode] = useState("daily"); // "daily" | "customer"   ← NEW
  const [selectedDate, setSelectedDate] = useState(today);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [dotDays, setDotDays] = useState({});
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [printJob, setPrintJob] = useState(null);
  const [showCal, setShowCal] = useState(!isMobile); // on mobile cal is collapsed by default
  const [machineFilter, setMachineFilter] = useState("");
  const [albumTypeFilter, setAlbumTypeFilter] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (mode !== "daily") return; // ← NEW: don't fetch while on the customer tab
    apiFetch(
      `/api/history/dates-with-completions?year=${calYear}&month=${calMonth}`,
    )
      .then(setDotDays)
      .catch(() => {});
  }, [calYear, calMonth, mode]);

  useEffect(() => {
    if (mode !== "daily") return; // ← NEW: don't fetch while on the customer tab
    setLoading(true);
    const params = new URLSearchParams({
      date: selectedDate,
      page: String(page),
      page_size: "20",
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (machineFilter) params.set("machine", machineFilter);
    if (albumTypeFilter) params.set("album_type", albumTypeFilter);
    apiFetch(`/api/history?${params}`)
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch((err) => {
        add(err.message, "error");
        setLoading(false);
      });
  }, [
    selectedDate,
    debouncedSearch,
    machineFilter,
    albumTypeFilter,
    page,
    mode,
  ]);

  function MiniCalendar() {
    const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    const startDay = new Date(calYear, calMonth - 1, 1).getDay();
    const cells = [];
    for (let i = 0; i < startDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];

    function selectDay(d) {
      const mm = String(calMonth).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      setSelectedDate(`${calYear}-${mm}-${dd}`);
      setPage(1);
      if (isMobile) setShowCal(false); // auto-collapse on mobile after selecting
    }

    const selDay = selectedDate.startsWith(
      `${calYear}-${String(calMonth).padStart(2, "0")}`,
    )
      ? parseInt(selectedDate.slice(8))
      : -1;

    return (
      <div style={{ background: "var(--bg3)", borderRadius: 8, padding: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <button
            onClick={() => {
              if (calMonth === 1) {
                setCalYear((y) => y - 1);
                setCalMonth(12);
              } else setCalMonth((m) => m - 1);
            }}
            style={{ color: "var(--text-sec)", fontSize: 16, padding: "0 6px" }}
          >
            ◀
          </button>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "var(--amber)",
              fontFamily: "var(--fm)",
            }}
          >
            {monthNames[calMonth - 1]} {calYear}
          </span>
          <button
            onClick={() => {
              if (calMonth === 12) {
                setCalYear((y) => y + 1);
                setCalMonth(1);
              } else setCalMonth((m) => m + 1);
            }}
            style={{ color: "var(--text-sec)", fontSize: 16, padding: "0 6px" }}
          >
            ▶
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7,1fr)",
            gap: 2,
            marginBottom: 4,
          }}
        >
          {DAYS.map((d) => (
            <div
              key={d}
              style={{
                textAlign: "center",
                fontSize: 9,
                color: "var(--text-dim)",
                fontWeight: 700,
                padding: "2px 0",
              }}
            >
              {d}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7,1fr)",
            gap: 2,
          }}
        >
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />;
            const hasDot = !!dotDays[String(d)];
            const isActive = d === selDay;
            return (
              <button
                key={d}
                onClick={() => selectDay(d)}
                style={{
                  position: "relative",
                  padding: "6px 2px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: isActive ? 800 : 500,
                  background: isActive ? "var(--amber)" : "transparent",
                  color: isActive
                    ? "var(--bg0)"
                    : hasDot
                      ? "var(--text-pri)"
                      : "var(--text-sec)",
                  border:
                    hasDot && !isActive
                      ? "1px solid var(--border)"
                      : "1px solid transparent",
                  minHeight: 32,
                }}
              >
                {d}
                {hasDot && !isActive && (
                  <span
                    style={{
                      position: "absolute",
                      bottom: 2,
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: 4,
                      height: 4,
                      borderRadius: "50%",
                      background: "var(--green)",
                      display: "block",
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
        <button
          onClick={() => {
            const t = new Date();
            setCalYear(t.getFullYear());
            setCalMonth(t.getMonth() + 1);
            setSelectedDate(slDateStr(t)); // ← fixed: Sri Lanka day, not UTC day
            setPage(1);
            if (isMobile) setShowCal(false);
          }}
          style={{
            marginTop: 8,
            width: "100%",
            padding: "6px 0",
            fontSize: 11,
            fontWeight: 700,
            color: "var(--amber)",
            background: "var(--bg2)",
            borderRadius: 4,
            border: "1px solid var(--border)",
          }}
        >
          Today
        </button>
      </div>
    );
  }

  const fmtDate = (iso) =>
    new Date(iso).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  const fmtTime = (iso) =>
    parseUTC(iso).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });

  const selectedLabel = new Date(selectedDate + "T00:00:00").toLocaleDateString(
    "en-GB",
    { day: "2-digit", month: "short", year: "numeric" },
  );

  return (
    <>
      <Shell title="JOB HISTORY" accent="var(--cyan)">
        {/* ── NEW: tabs ── */}
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          {[
            ["daily", "Daily History"],
            ["customer", "Customer Monthly"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setMode(k)}
              style={{
                flex: isMobile ? 1 : "unset",
                padding: "9px 18px",
                fontSize: 13,
                fontWeight: 800,
                borderRadius: 6,
                background: mode === k ? "var(--cyan)" : "var(--bg2)",
                color: mode === k ? "#000" : "var(--text-sec)",
                border: `1px solid ${mode === k ? "var(--cyan)" : "var(--border)"}`,
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        {/* ── NEW: customer monthly report ── */}
        {mode === "customer" && <CustomerMonthReport addToast={add} />}

        {/* ── existing daily history (unchanged, only wrapped in mode check) ── */}
        {mode === "daily" &&
          (isMobile ? (
            /* On mobile: search bar + calendar toggle up top, then list */
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Search + calendar toggle row */}
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Job no / Studio / Couple…"
                  style={{ flex: 1, margin: 0 }}
                />
                <button
                  onClick={() => setShowCal((p) => !p)}
                  style={{
                    padding: "0 14px",
                    background: showCal ? "var(--cyan)" : "var(--bg3)",
                    color: showCal ? "#000" : "var(--text-sec)",
                    border: `1px solid ${showCal ? "var(--cyan)" : "var(--border)"}`,
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: 12,
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Calendar size={14} />
                  {selectedDate.slice(5).replace("-", "/")}
                </button>
              </div>

              <select
                value={machineFilter}
                onChange={(e) => {
                  setMachineFilter(e.target.value);
                  setPage(1);
                }}
                style={{ margin: 0 }}
              >
                <option value="">All Machines</option>
                {MACHINES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                value={albumTypeFilter}
                onChange={(e) => {
                  setAlbumTypeFilter(e.target.value);
                  setPage(1);
                }}
                style={{ margin: 0 }}
              >
                <option value="">All Album Types</option>
                {ALBUM_TYPES.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
              {search && (
                <button
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  style={{
                    fontSize: 12,
                    color: "var(--red)",
                    textAlign: "left",
                  }}
                >
                  Clear search
                </button>
              )}
              {showCal && <MiniCalendar />}
              {data && (
                <div
                  style={{
                    background: "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
                    {search ? "matching jobs" : selectedLabel}
                  </span>
                  <span
                    style={{
                      fontFamily: "var(--fd)",
                      fontSize: 24,
                      fontWeight: 900,
                      color: "var(--cyan)",
                    }}
                  >
                    {data.total}
                  </span>
                </div>
              )}
              <HistoryList
                data={data}
                loading={loading}
                search={search}
                selectedDate={selectedDate}
                fmtDate={fmtDate}
                fmtTime={fmtTime}
                setPrintJob={setPrintJob}
                page={page}
                setPage={setPage}
                addToast={add}
              />
            </div>
          ) : (
            /* Desktop: sidebar + list */
            <div
              className="r-history-layout"
              style={{
                display: "grid",
                gridTemplateColumns: "240px 1fr",
                gap: 16,
                alignItems: "start",
              }}
            >
              <div
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                <MiniCalendar />
                <div
                  style={{
                    background: "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: 12,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--text-dim)",
                      textTransform: "uppercase",
                      letterSpacing: ".1em",
                      fontWeight: 700,
                      marginBottom: 6,
                    }}
                  >
                    Search
                  </div>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Job no / Studio / Couple…"
                    style={{ margin: 0 }}
                  />
                  {search && (
                    <button
                      onClick={() => {
                        setSearch("");
                        setPage(1);
                      }}
                      style={{
                        marginTop: 6,
                        fontSize: 12,
                        color: "var(--red)",
                        width: "100%",
                        textAlign: "center",
                      }}
                    >
                      ✕ Clear
                    </button>
                  )}

                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      marginTop: 10,
                    }}
                  >
                    <select
                      value={machineFilter}
                      onFocus={() => setOpen(true)}
                      onBlur={() => setOpen(false)}
                      onChange={(e) => {
                        setMachineFilter(e.target.value);
                        setPage(1);
                        setOpen(false);
                      }}
                      style={{
                        width: "100%",
                        paddingRight: "40px",
                        appearance: "none",
                        WebkitAppearance: "none",
                        MozAppearance: "none",
                      }}
                    >
                      <option value="">All Machines</option>
                      {MACHINES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>

                    <ChevronDown
                      size={18}
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`,
                        transition: "transform 0.2s ease",
                        pointerEvents: "none",
                        color: "#888",
                      }}
                    />
                  </div>

                  <select
                    value={albumTypeFilter}
                    onChange={(e) => {
                      setAlbumTypeFilter(e.target.value);
                      setPage(1);
                    }}
                    style={{ marginTop: 8 }}
                  >
                    <option value="">All Album Types</option>
                    {ALBUM_TYPES.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                {data && (
                  <div
                    style={{
                      background: "var(--bg2)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--text-dim)",
                        textTransform: "uppercase",
                        letterSpacing: ".1em",
                        fontWeight: 700,
                        marginBottom: 8,
                      }}
                    >
                      Results
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--fd)",
                        fontSize: 32,
                        fontWeight: 900,
                        color: "var(--cyan)",
                        lineHeight: 1,
                      }}
                    >
                      {data.total}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--text-dim)",
                        marginTop: 4,
                      }}
                    >
                      {search
                        ? "matching jobs"
                        : `completed on ${fmtDate(selectedDate + "T00:00:00")}`}
                    </div>
                  </div>
                )}
              </div>
              <HistoryList
                data={data}
                loading={loading}
                search={search}
                selectedDate={selectedDate}
                fmtDate={fmtDate}
                fmtTime={fmtTime}
                setPrintJob={setPrintJob}
                page={page}
                setPage={setPage}
                addToast={add}
              />
            </div>
          ))}
      </Shell>
      {printJob && (
        <PrintJobCardModal job={printJob} onClose={() => setPrintJob(null)} />
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}
// ── History card ──────────────────────────────────────────────────────────────
function HistoryCard({ job, fmtDate, fmtTime, onPrint, addToast }) {
  const [expanded, setExpanded] = useState(false);
  const isMobile = useIsMobile();
  const totalMinutes =
    job.logs
      ?.filter((l) => l.duration_minutes)
      .reduce((s, l) => s + l.duration_minutes, 0) || 0;
  const hadDelay = job.logs?.some((l) => l.is_delayed);

  return (
    <div
      style={{
        background: "var(--bg2)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        overflow: "hidden",
        borderLeft: hadDelay
          ? "4px solid var(--red)"
          : "4px solid var(--green)",
      }}
    >
      <div
        onClick={() => setExpanded((p) => !p)}
        style={{ padding: "12px 14px", cursor: "pointer" }}
      >
        <div
          className="r-history-card-header"
          style={{ display: "flex", alignItems: "center", gap: 10 }}
        >
          <span
            style={{
              fontFamily: "var(--fm)",
              fontSize: 22,
              color: "var(--amber)",
              fontWeight: 800,
              minWidth: isMobile ? 70 : 90,
              flexShrink: 0,
            }}
          >
            {job.job_no}
          </span>
          <div
            style={{ flex: 1, minWidth: 0, display: "inline-flex", gap: 15 }}
          >
            <div
              style={{
                fontSize: 19,
                fontWeight: 700,
                color: "var(--text-pri)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {job.customer}
            </div>
            {job.couple_name && (
              <div
                style={{
                  fontSize: 14,
                  color: "var(--text-sec)",
                  marginTop: "5px",
                }}
              >
                {job.couple_name}
              </div>
            )}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexShrink: 0,
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            <AlbumTypeBadge type={job.album_type} /> {/* ADD */}
            <span
              style={{
                fontSize: 9,
                padding: "2px 7px",
                borderRadius: 4,
                fontWeight: 700,
                background: hadDelay ? "var(--danger-bg)" : "var(--success-bg)",
                color: hadDelay ? "var(--red)" : "var(--green)",
                border: `1px solid ${hadDelay ? "var(--red)" : "var(--green)"}`,
              }}
            >
              {hadDelay ? "LATE" : "✓"}
            </span>
            {totalMinutes > 0 && !isMobile && (
              <span
                style={{
                  fontSize: 13,
                  color: "var(--text-pri)",
                  fontFamily: "var(--fm)",
                }}
              >
                {Math.floor(totalMinutes / 60)}h{totalMinutes % 60}m
              </span>
            )}
            <span style={{ color: "var(--text-dim)", fontSize: 11 }}>
              {expanded ? "▲" : "▼"}
            </span>
          </div>
        </div>
      </div>
      {expanded && (
        <div
          className="si"
          style={{
            borderTop: "1px solid var(--border)",
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            <Chip label="Size" value={job.print_size} accent="#3b82f6" />
            <Chip label="Pages" value={job.print_pages} accent="#3b82f6" />
            <Chip label="Lam" value={job.laminate_type} accent="#06b6d4" />
            <Chip label="Laser" value={job.laser_cover_type} accent="#a855f7" />
            <Chip label="Rexing" value={job.bind_rexing_no} accent="#22c55e" />
            <Chip label="Box" value={job.box_type} accent="#f59e0b" />
            <Chip label="Deliver" value={job.delivery_type} accent="#888" />
            {job.box_pouch_status && (
              <Chip
                label="Box/Pouch"
                value={
                  job.box_pouch_status === "COMPLETE"
                    ? "Complete"
                    : "Processing"
                }
                accent={
                  job.box_pouch_status === "COMPLETE" ? "#22c55e" : "#f59e0b"
                }
              />
            )}
          </div>
          <PaymentField job={job} addToast={addToast} />
          <StageRow job={job} />
          {job.special_note && <SpecialNote note={job.special_note} />}
          <DelayReasonsList logs={job.logs} />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button
              onClick={onPrint}
              style={{
                padding: "8px 16px",
                fontSize: 12,
                fontWeight: 700,
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 6,
              }}
            >
              🖨 Print Job Card
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function buildDayPlanPrintHTML(jobs) {
  const today = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const rows = jobs
    .map(
      (j, i) => `
    <tr>
      <td class="idx">${i + 1}</td>
      <td class="jobno">${j.job_no}</td>
      <td>${j.customer || ""}${j.couple_name ? `<div class="couple">${j.couple_name}</div>` : ""}</td>
      <td>${j.print_pages || "-"}</td>
      <td>${j.print_size || "-"}</td>
      <td class="chk">☐</td>
    </tr>`,
    )
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Day Plan - ${today}</title>
  <style>
    @page { size: A5; margin: 10mm; }
    body{ font-family: Arial, sans-serif; margin:0; padding:0; color:#111; }
    .header{ text-align:center; border-bottom:2px solid #000; padding-bottom:8px; margin-bottom:10px; }
    .title{ font-size:18px; font-weight:900; letter-spacing:.04em; }
    .date{ font-size:12px; color:#555; margin-top:2px; }
    table{ width:100%; border-collapse:collapse; font-size:11px; }
    th{ background:#111; color:#fff; padding:5px 6px; text-align:left; font-size:9px; letter-spacing:.05em; text-transform:uppercase; }
    td{ padding:5px 6px; border-bottom:1px solid #ccc; vertical-align:top; }
    .idx{ width:20px; color:#888; }
    .jobno{ font-weight:800; }
    .couple{ font-size:9px; color:#777; }
    .chk{ width:22px; text-align:center; font-size:14px; }
    .footer{ margin-top:14px; font-size:9px; color:#999; text-align:right; }
    @media print{ body{ padding:0; } }
  </style></head><body>
    <div class="header">
      <div class="title">DAY PLAN</div>
      <div class="date">${today} · ${jobs.length} job${jobs.length !== 1 ? "s" : ""}</div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Job No</th><th>Customer</th><th>Pages</th><th>Size</th><th>✓</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="footer">Printed ${new Date().toLocaleString("en-GB")}</div>
  </body></html>`;
}

// ── Print helpers ─────────────────────────────────────────────────────────────
// ── Job card printing (A5): Album / Box / Cover ──────────────────────
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const ALBUM_PRINT_STYLES = {
  NORMAL: { title: "MAGAZINE ALBUM", color: "#15803d" },
  STORY: { title: "STORY ALBUM", color: "#c0392b" },
  REBIND: { title: "REBIND ALBUM", color: "#1d6fb8" },
};

function pDate(iso, utc = false) {
  if (!iso) return "";
  const d = utc ? parseUTC(iso) : new Date(iso);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Colombo",
  });
}

// "SF10 - 12x24" -> { name: "SF10", size: "12x24" }
function splitBox(boxType) {
  const parts = String(boxType || "").split(/\s+-\s+/);
  return { name: parts[0] || "", size: parts.slice(1).join(" - ") };
}

function buildNoteHTML(job) {
  const lines = [];
  if (job.special_note) lines.push(esc(job.special_note));
  lines.push(`DELEVERY DT - ${esc(pDate(job.dele_date)).replace(/\//g, " ")}`);
  lines.push(`DELEVERY TY - ${esc(job.delivery_type)}`);
  return `<div class="note"><span class="note-t">NOTE :</span>
    <div class="note-b">${lines.join("<br>")}</div></div>`;
}

const PRINT_CSS = `
  @page { size: A5 portrait; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; margin: 0; color: #222; }
  .title { text-align: center; font-size: 22px; font-weight: 900; line-height: 1.15; }
  .jobno { text-align: center; font-size: 20px; font-weight: 900; margin: 4px 0 8px; }
  .who { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; margin-bottom: 8px; }
  .who b { font-size: 11px; }
  .urgent { display:inline-block; background:#c00; color:#fff; font-size:10px; padding:1px 7px; border-radius:3px; margin-left:6px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
  td { border: 1.5px solid #222; padding: 6px 8px; font-size: 12px; font-weight: 700; height: 30px; }
  td.l { background: #fff; font-size: 11px; width: 24%; }
  .sec { font-size: 12px; font-weight: 900; margin: 8px 0 2px; }
  .note { border: 1.5px solid #d9534f; border-radius: 2px; padding: 6px 10px; margin-top: 10px; min-height: 70px; }
  .note-t { color: #d9534f; font-weight: 900; font-size: 12px; }
  .note-b { color: #d9534f; font-weight: 900; font-size: 13px; text-align: center; line-height: 1.5; text-transform: uppercase; }
  .big td { height: 60px; font-size: 20px; text-align: center; }
  .big td.l { font-size: 20px; }
  .printed { margin-top: 6px; font-size: 8px; color: #aaa; text-align: right; }
`;

function wrapHTML(title, body) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>${PRINT_CSS}</style></head><body>${body}
  <div class="printed">Printed ${new Date().toLocaleString("en-GB")}</div></body></html>`;
}

function headerHTML(job, title, color) {
  return `<div class="title" style="color:${color}">${esc(title)}</div>
    <div class="jobno">JOB NO : ${esc(job.job_no)}${job.priority === "URGENT" ? '<span class="urgent">URGENT</span>' : ""}</div>`;
}

function buildAlbumCardHTML(job) {
  const st = ALBUM_PRINT_STYLES[job.album_type] || ALBUM_PRINT_STYLES.NORMAL;
  const isNormal = !job.album_type || job.album_type === "NORMAL";
  const orderNo =
    job.order_no ||
    (job.print_pages ? `${job.job_no}-${job.print_pages}` : job.job_no);

  const row = (a, av, b, bv) =>
    `<tr><td class="l">${a}</td><td>${esc(av)}</td><td class="l">${b}</td><td>${esc(bv)}</td></tr>`;
  const sec = (n, label, rows) =>
    `<div class="sec">${n} - ${label}</div><table>${rows}</table>`;

  const body = `
    ${headerHTML(job, `JOB CARD - ${st.title}`, st.color)}
    <div class="who">
      <div><b>CUSTOMER :</b><br>${esc(job.customer)}</div>
      <div style="text-align:right"><b>COUPLE NAME :</b><br>${esc(job.couple_name)}</div>
    </div>
    <table>${row("ORDER DATE", pDate(job.order_date, true), "DELE DATE", pDate(job.dele_date))}</table>
    ${sec(1, "PRINTING",
      row("SIZE", job.print_size, "PAGES", job.print_pages) +
      row("PRINTING BY", "", "ORDER NO", orderNo))}
    ${sec(2, isNormal ? "ACCU BIND" : "BINDING",
      row(isNormal ? "ACCU mm" : "mm", "", isNormal ? "ACCU BY" : "BIND BY", ""))}
    ${sec(3, "LAMINATING", row("LAMINATING", job.laminate_type, "LAMINATIN Q", ""))}
    ${sec(4, "BIND", row("COVER :", job.laser_cover_type, "REXING NO", job.bind_rexing_no))}
    ${sec(5, "FINISHING", row("BOX :", job.box_type, "FINISHING BY", ""))}
    ${buildNoteHTML(job)}`;
  return wrapHTML(`Job Card - ${job.job_no}`, body);
}

const PRONTO_FROM_LINES = [
  "ILAB GAMPAHA",
  "NO : 06 SUDHARSHANA MAWATHA ,",
  "GAMPAHA",
  "SURESH - 07 1032 1032 / 033 22 39 000.",
];

function buildProntoLabelHTML(job) {
  const toHTML = esc((job.pronto_address || "").trim()).replace(/\n/g, "<br>");
  const fromHTML = PRONTO_FROM_LINES.map(esc).join("<br>");
  const red = "#e53935";
  const box = (inner) =>
    `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="${red}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="60" height="60"/>${inner}</svg>`;
  const icons = [
    // hands + box
    box('<path d="M20 28l12-7 12 7v13l-12 7-12-7z"/><path d="M20 28l12 7 12-7M32 35v13"/><path d="M10 44c4 8 10 12 18 12M54 44c-4 8-10 12-18 12"/>'),
    // this side up
    box('<path d="M22 34V14M16 20l6-6 6 6M42 34V14M36 20l6-6 6 6"/><path d="M12 42h40M12 50h40"/>'),
    // fragile glass
    box('<path d="M16 12h32l-4 14c-2 6-8 8-12 8s-10-2-12-8z"/><path d="M32 34v16M22 52h20"/>'),
    // keep dry
    box('<path d="M10 32c0-12 10-20 22-20s22 8 22 20z"/><path d="M32 32v18c0 4-6 4-6 0"/>'),
  ].join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pronto Label - ${esc(job.job_no)}</title>
  <style>
    @page { size: A5 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; margin: 0; color: #000; }
    .row { display: flex; gap: 14px; }
    .tag { font-weight: 900; font-size: 20px; min-width: 70px; text-align: right; padding-top: 3px; }
    .txt { font-weight: 900; font-size: 24px; line-height: 1.35; text-transform: uppercase; }
    .from .tag { font-size: 18px; }
    .from .txt { font-size: 17px; line-height: 1.4; }
    .icons { display: flex; gap: 6px; justify-content: center; margin: 14px 0 0; }
    .fragile { text-align: center; color: ${red}; font-weight: 900; font-size: 22px; letter-spacing: .04em; margin: 2px 0 14px; }
  </style></head><body>
    <div class="row"><div class="tag">TO :</div><div class="txt">${toHTML}</div></div>
    <div class="icons">${icons}</div>
    <div class="fragile">FRAGILE</div>
    <div class="row from"><div class="tag">FROM :</div><div class="txt">${fromHTML}</div></div>
  </body></html>`;
}

function buildBoxCardHTML(job) {
  const { name, size } = splitBox(job.box_type);
  const body = `
    ${headerHTML(job, "BOX JOB CARD", "#2f6db5")}
    <div class="who" style="flex-direction:column;gap:2px">
      <div><b>DATE :</b> ${esc(pDate(job.order_date, true))}</div>
      <div><b>CUSTOMER :</b> ${esc(job.customer)}</div>
      <div><b>COUPLE NAME :</b> ${esc(job.couple_name)}</div>
    </div>
    <table class="big">
      <tr><td class="l">BOX :</td><td>${esc(name)}</td></tr>
      <tr><td class="l">SIZE</td><td>${esc(size || job.print_size)}</td></tr>
    </table>
    <table><tr><td class="l" style="font-size:14px">FINISHING BY</td><td></td></tr></table>
    ${buildNoteHTML(job)}`;
  return wrapHTML(`Box Job Card - ${job.job_no}`, body);
}

function buildCoverCardHTML(job) {
  const body = `
    ${headerHTML(job, "COVER JOB CARD", "#d9534f")}
    <div class="who" style="flex-direction:column;gap:2px">
      <div><b>DATE :</b> ${esc(pDate(job.order_date, true))}</div>
      <div><b>CUSTOMER :</b> ${esc(job.customer)}</div>
      <div><b>COUPLE NAME :</b> ${esc(job.couple_name)}</div>
    </div>
    <table class="big">
      <tr><td class="l">COVER :</td><td>${esc(job.laser_cover_type)}</td></tr>
      <tr><td class="l">SIZE</td><td>${esc(job.print_size)}</td></tr>
    </table>
    <table><tr><td class="l" style="font-size:14px">FINISHING BY</td><td></td></tr></table>
    ${buildNoteHTML(job)}`;
  return wrapHTML(`Cover Job Card - ${job.job_no}`, body);
}

function openPrintWindow(html) {
  const win = window.open("", "_blank", "width=800,height=900");
  if (!win) {
    window.alert("Please allow pop-ups to print.");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 400);
}

function PrintJobCardModal({ job, onClose }) {
  const isMobile = useIsMobile();
  const hasCover = !!(job.laser_cover_type || "").trim();
  const hasBox = !!(job.box_type || "").trim();
  const hasProntoAddress =
    job.delivery_type === "PRONTO" && !!(job.pronto_address || "").trim();

  const options = [
    {
      key: "album",
      label: "Album Job Card",
      sub: (ALBUM_PRINT_STYLES[job.album_type] || ALBUM_PRINT_STYLES.NORMAL).title,
      color: (ALBUM_PRINT_STYLES[job.album_type] || ALBUM_PRINT_STYLES.NORMAL).color,
      enabled: true,
      build: buildAlbumCardHTML,
    },
    {
      key: "box",
      label: "Box Job Card",
      sub: hasBox ? job.box_type : "No box on this job",
      color: "#2f6db5",
      enabled: hasBox,
      build: buildBoxCardHTML,
    },
    {
      key: "cover",
      label: "Cover Job Card",
      sub: hasCover ? job.laser_cover_type : "No cover on this job",
      color: "#d9534f",
      enabled: hasCover,
      build: buildCoverCardHTML,
    },
    {
  key: "pronto",
  label: "Pronto Address Label",
  sub: hasProntoAddress
    ? (job.pronto_address || "").split("\n")[0]
    : job.delivery_type === "PRONTO"
      ? "No address entered yet"
      : "Delivery type is not PRONTO",
  color: "#e53935",
  enabled: hasProntoAddress,
  build: buildProntoLabelHTML,
},
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9800,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 420,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: ".1em" }}>
            Print Job Card (A5)
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "var(--amber)", fontFamily: "var(--fm)" }}>
            {job.job_no}
          </div>
          <div style={{ fontSize: 14, color: "var(--text-sec)" }}>
            {job.customer}
            {job.couple_name ? ` / ${job.couple_name}` : ""}
          </div>
        </div>

        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-pri)" }}>
          Which job card do you want to print?
        </div>

        {options.map((o) => (
          <button
            key={o.key}
            disabled={!o.enabled}
            onClick={() => {
              openPrintWindow(o.build(job));
              onClose();
            }}
            style={{
              textAlign: "left",
              padding: "12px 14px",
              borderRadius: 8,
              background: "var(--bg2)",
              border: `1px solid ${o.enabled ? o.color : "var(--border)"}`,
              borderLeft: `5px solid ${o.enabled ? o.color : "var(--border)"}`,
              opacity: o.enabled ? 1 : 0.45,
              cursor: o.enabled ? "pointer" : "not-allowed",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, color: o.enabled ? o.color : "var(--text-dim)" }}>
              🖨 {o.label}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-sec)", marginTop: 2 }}>{o.sub}</div>
          </button>
        ))}

        <button
          onClick={onClose}
          style={{
            padding: "11px 0",
            background: "var(--bg3)",
            color: "var(--text-sec)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            fontWeight: 700,
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function DayPlanModal({ onClose }) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const isMobile = useIsMobile();

  useEffect(() => {
    api
      .jobs(false)
      .then((list) => {
        setJobs(list);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(filteredJobs) {
    setSelected((prev) => {
      const allSelected =
        filteredJobs.length > 0 && filteredJobs.every((j) => prev.has(j.id));
      const next = new Set(prev);
      if (allSelected) {
        filteredJobs.forEach((j) => next.delete(j.id));
      } else {
        filteredJobs.forEach((j) => next.add(j.id));
      }
      return next;
    });
  }

  const filtered = jobs.filter((j) => matchesSearch(j, search));

  function createPlan() {
    const chosen = jobs.filter((j) => selected.has(j.id));
    if (chosen.length === 0) return;
    const win = window.open("", "_blank", "width=800,height=900");
    win.document.write(buildDayPlanPrintHTML(chosen));
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9600,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 20,
          width: "100%",
          maxWidth: 560,
          maxHeight: isMobile ? "92dvh" : "88vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
              }}
            >
              Day Plan
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}>
              Select Jobs for Today's Plan
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "8px 12px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search Job No / Studio / Couple…"
        />

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
            {selected.size} selected of {jobs.length}
          </span>
          <button
            onClick={() => toggleAll(filtered)}
            style={{
              padding: "5px 12px",
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 5,
              background: "var(--bg3)",
              color: "var(--amber)",
              border: "1px solid var(--amber)",
            }}
          >
            {filtered.length > 0 && filtered.every((j) => selected.has(j.id))
              ? "Unselect All"
              : "Select All"}
          </button>
        </div>

        {loading ? (
          <div
            style={{ textAlign: "center", padding: "30px 0", color: "var(--text-dim)" }}
          >
            Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div
            style={{ textAlign: "center", padding: "30px 0", color: "var(--text-dim)" }}
          >
            No active jobs found.
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              maxHeight: 360,
              overflowY: "auto",
            }}
          >
            {filtered.map((j) => (
              <label
                key={j.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: selected.has(j.id) ? "var(--bg3)" : "var(--bg2)",
                  border: `1px solid ${selected.has(j.id) ? "var(--amber)" : "var(--border)"}`,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={selected.has(j.id)}
                  onChange={() => toggle(j.id)}
                  style={{ width: 16, height: 16, margin: 0, flexShrink: 0 }}
                />
                <span
                  style={{
                    fontFamily: "var(--fm)",
                    fontSize: 13,
                    fontWeight: 800,
                    color: "var(--amber)",
                    minWidth: 70,
                    flexShrink: 0,
                  }}
                >
                  {j.job_no}
                </span>
                <span
                  style={{
                    flex: 1,
                    fontSize: 13,
                    color: "var(--text-pri)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {j.customer}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0 }}>
                  {j.print_size || "-"}
                </span>
                <span style={{ fontSize: 11, color: "var(--text-dim)", flexShrink: 0 }}>
                  {j.print_pages ? `${j.print_pages}p` : "-"}
                </span>
              </label>
            ))}
          </div>
        )}

        <button
          onClick={createPlan}
          disabled={selected.size === 0}
          style={{
            padding: "13px 0",
            background: selected.size > 0 ? "var(--amber)" : "var(--bg3)",
            color: selected.size > 0 ? "#000" : "var(--text-dim)",
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
          }}
        >
          Create Day Plan ({selected.size})
        </button>
      </div>
    </div>
  );
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.innerWidth <= 640);
  useEffect(() => {
    const fn = () => setMobile(window.innerWidth <= 640);
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return mobile;
}

const IS_BOXMAKER = ROLE === "BOXMAKE";

function BoxDoneHistoryModal({ onClose, addToast, initialDate }) {
  const isMobile = useIsMobile();
  const todayStr = slDateStr(new Date());
  const startDate = initialDate || todayStr;

  const [selectedDate, setSelectedDate] = useState(startDate);
  const [calYear, setCalYear] = useState(+startDate.slice(0, 4));
  const [calMonth, setCalMonth] = useState(+startDate.slice(5, 7));
  const [dotDays, setDotDays] = useState({});
  const [showCal, setShowCal] = useState(false);

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewJob, setViewJob] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [selectedDate]);

  useEffect(() => {
    api
      .boxJobDoneDates(calYear, calMonth)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [calYear, calMonth]);

  useEffect(() => {
    setLoading(true);
    api
      .boxJobsDone(debounced, page, selectedDate)
      .then((d) => setData(d))
      .catch((err) => addToast?.(err.message, "error"))
      .finally(() => setLoading(false));
  }, [debounced, page, selectedDate]);

  async function openJob(j) {
    try {
      setViewJob(await api.getJob(j.id));
    } catch (err) {
      addToast?.(err.message, "error");
    }
  }

  const fmtDone = (iso) =>
    parseUTC(iso).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Colombo",
    });

  const dateLabel = new Date(selectedDate + "T00:00:00").toLocaleDateString(
    "en-GB",
    { day: "2-digit", month: "short", year: "numeric" },
  );
  const isToday = selectedDate === todayStr;

  return (
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "var(--overlay)",
          display: "flex",
          alignItems: isMobile ? "flex-end" : "center",
          justifyContent: "center",
          zIndex: 9300,
        }}
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: "var(--bg1)",
            border: "1px solid var(--green)",
            borderRadius: isMobile ? "16px 16px 0 0" : 12,
            padding: 20,
            width: "100%",
            maxWidth: 560,
            maxHeight: isMobile ? "92dvh" : "88vh",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-dim)",
                  textTransform: "uppercase",
                  letterSpacing: ".1em",
                }}
              >
                Box Maker
              </div>
              <div
                style={{ fontSize: 18, fontWeight: 800, color: "var(--green)" }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <CheckCircle2 size={18} /> Finished Boxes{" "}
                  {data ? `(${data.total})` : ""}
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                padding: "8px 12px",
                background: "var(--bg3)",
                color: "var(--text-sec)",
                border: "1px solid var(--border)",
                borderRadius: 6,
                fontWeight: 700,
              }}
            >
              ✕
            </button>
          </div>

          {/* Date filter */}
          <button
            type="button"
            onClick={() => setShowCal((p) => !p)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "9px 12px",
              background: "var(--bg3)",
              color: "var(--text-pri)",
              border: "1px solid var(--green)",
              borderRadius: 6,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 14,
            }}
          >
            <Calendar size={14} />
            {dateLabel}
            {isToday && (
              <span
                style={{
                  fontSize: 10,
                  color: "var(--green)",
                  marginLeft: "auto",
                }}
              >
                TODAY
              </span>
            )}
          </button>

          {showCal && (
            <div style={{ maxWidth: 280 }}>
              <EntryCalendar
                year={calYear}
                month={calMonth}
                onYearMonth={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                dotDays={dotDays}
                selectedDate={selectedDate}
                onSelect={setSelectedDate}
                onAfterSelect={() => setShowCal(false)}
                accent="var(--green)"
              />
            </div>
          )}

          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Job No / Studio / Couple / Done by…"
          />

          {loading && (
            <div
              style={{
                textAlign: "center",
                padding: "20px 0",
                color: "var(--text-dim)",
              }}
            >
              LOADING…
            </div>
          )}
          {!loading && data?.jobs?.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "30px 0",
                color: "var(--text-dim)",
              }}
            >
              {isToday
                ? "NO FINISHED BOXES TODAY"
                : `NO FINISHED BOXES ON ${dateLabel.toUpperCase()}`}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {!loading &&
              data?.jobs?.map((j) => (
                <button
                  key={j.id}
                  onClick={() => openJob(j)}
                  style={{
                    textAlign: "left",
                    background: "var(--success-bg)",
                    border: "1px solid var(--border)",
                    borderLeft: "4px solid var(--green)",
                    borderRadius: 8,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--fm)",
                        fontSize: 15,
                        fontWeight: 800,
                        color: "var(--amber)",
                      }}
                    >
                      {j.job_no}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "var(--green)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Check size={12} /> {j.done_by} · {fmtDone(j.done_at)}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "var(--text-pri)",
                    }}
                  >
                    {j.customer}
                    {j.couple_name ? ` / ${j.couple_name}` : ""}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Chip label="Box" value={j.box_name} accent="#f59e0b" />
                    <Chip label="Size" value={j.box_size} accent="#3b82f6" />
                  </div>
                </button>
              ))}
          </div>

          {data && data.pages > 1 && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 8,
              }}
            >
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                ◀ Prev
              </button>
              <span style={{ color: "var(--text-dim)", fontSize: 13 }}>
                {page} / {data.pages}
              </span>
              <button
                disabled={page === data.pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next ▶
              </button>
            </div>
          )}
        </div>
      </div>

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={addToast}
        />
      )}
    </>
  );
}


function BoxMakerPage() {
  const { toasts, add } = useToast();
  const isMobile = useIsMobile();

  const todayStr = slDateStr(new Date());
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [dotDays, setDotDays] = useState({});
  const [showCal, setShowCal] = useState(!isMobile);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("all"); // all / pending / done
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [viewJob, setViewJob] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [myName, setMyName] = useState(
    () => localStorage.getItem("ilab-box-name") || "",
  );

  const accent = "#f59e0b";
  const searching = !!debounced.trim();
  const canMark = !IS_SUPERVISOR; // boxmaker + admin

  async function openJob(j) {
    try {
      setViewJob(await api.getJob(j.id));
    } catch (err) {
      add(err.message, "error");
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [selectedDate, status]);

  useEffect(() => {
    api
      .boxJobDates(calYear, calMonth)
      .then(setDotDays)
      .catch(() => setDotDays({}));
  }, [calYear, calMonth]);

  const reload = useCallback(async () => {
    try {
      setIfChanged(setData)(
        await api.boxJobs(selectedDate, debounced, page, status),
      );
    } catch (err) {
      add(err.message, "error");
    }
  }, [selectedDate, debounced, page, status]);

  usePolling(
    reload,
    POLL_INTERVAL_MS,
    true,
    `${selectedDate}|${debounced}|${page}|${status}`,
  );

  async function toggleDone(j) {
    if (!canMark) {
      add("Supervisor is view-only.", "error");
      return;
    }
    const markDone = !j.is_done;
    if (markDone && !myName.trim()) {
      add("Please enter your name first.", "error");
      return;
    }
    if (!markDone && !window.confirm(`Undo "done" for ${j.job_no}?`)) return;

    setBusyId(j.id);
    try {
      await api.boxJobDone(j.id, markDone, myName.trim());
      if (markDone) localStorage.setItem("ilab-box-name", myName.trim());
      add(
        markDone
          ? `✓ Box ${j.job_no} marked done.`
          : `Box ${j.job_no} set back to pending.`,
        markDone ? "success" : "info",
      );
      await reload();
    } catch (err) {
      add(err.message, "error");
    } finally {
      setBusyId(null);
    }
  }

  const dateLabel = new Date(selectedDate + "T00:00:00").toLocaleDateString(
    "en-GB",
    { day: "2-digit", month: "short", year: "numeric" },
  );
  const fmtShort = (iso) =>
    parseUTC(iso).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Colombo",
    });

  const FILTERS = [
    ["all", "All", data?.total],
    ["pending", "Pending", data?.pending_count],
    ["done", "Done", data?.done_count],
  ];

  return (
    <>
      <Shell
        title={
          IS_PRIVILEGED ? "BOX LIST - ADMIN VIEW" : "BOX MAKER - DAILY LIST"
        }
        accent={accent}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "240px 1fr",
            gap: 16,
            alignItems: "start",
          }}
        >
          {/* ── Left column ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {canMark && (
              <div>
                <label>Your name *</label>
                <input
                  value={myName}
                  onChange={(e) =>
                    setMyName(
                      e.target.value.replace(/\b\w/g, (c) => c.toUpperCase()),
                    )
                  }
                  placeholder="Enter your name"
                />
              </div>
            )}

            <button
              onClick={() => setShowCal((p) => !p)}
              style={{
                padding: "9px 12px",
                background: showCal ? accent : "var(--bg3)",
                color: showCal ? "#000" : "var(--text-pri)",
                border: `1px solid ${accent}`,
                borderRadius: 6,
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
              }}
            >
              <Calendar size={14} /> {dateLabel}
              {selectedDate === todayStr && (
                <span style={{ marginLeft: "auto", fontSize: 10 }}>TODAY</span>
              )}
            </button>

            {showCal && (
              <EntryCalendar
                year={calYear}
                month={calMonth}
                onYearMonth={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                dotDays={dotDays}
                selectedDate={selectedDate}
                onSelect={setSelectedDate}
                onAfterSelect={() => isMobile && setShowCal(false)}
                accent={accent}
              />
            )}

            {data && (
              <div
                style={{
                  background: "var(--bg2)",
                  border: `1px solid ${accent}55`,
                  borderTop: `3px solid ${accent}`,
                  borderRadius: 8,
                  padding: "12px 14px",
                  display: "flex",
                  gap: 10,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: 10,
                      color: "var(--text-dim)",
                      textTransform: "uppercase",
                    }}
                  >
                    Done
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--fd)",
                      fontSize: 28,
                      fontWeight: 900,
                      color: "var(--green)",
                    }}
                  >
                    {data.done_count}
                  </div>
                </div>
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: 10,
                      color: "var(--text-dim)",
                      textTransform: "uppercase",
                    }}
                  >
                    Not Done
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--fd)",
                      fontSize: 28,
                      fontWeight: 900,
                      color: "var(--red)",
                    }}
                  >
                    {data.pending_count}
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => setShowDone(true)}
              style={{
                padding: "10px 12px",
                background: "var(--success-bg)",
                color: "var(--green)",
                border: "1px solid var(--green)",
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 13,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  justifyContent: "center",
                }}
              >
                <CheckCircle2 size={14} /> Finished Boxes History{" "}
                <ChevronRight size={14} />
              </span>
            </button>
          </div>

          {/* ── Job list ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search ALL box jobs (any date, done or not)…"
            />

            {searching && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--amber)",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Search size={14} style={{ flexShrink: 0 }} />
                Searching every box job card (all dates). Clear the search to go
                back to {dateLabel}.
              </div>
            )}

            {/* Status filter */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {FILTERS.map(([k, lbl, n]) => (
                <button
                  key={k}
                  onClick={() => setStatus(k)}
                  style={{
                    padding: "7px 14px",
                    fontSize: 12,
                    fontWeight: 800,
                    borderRadius: 6,
                    background: status === k ? accent : "var(--bg2)",
                    color: status === k ? "#000" : "var(--text-sec)",
                    border: `1px solid ${status === k ? accent : "var(--border)"}`,
                  }}
                >
                  {lbl} {n != null ? `(${n})` : ""}
                </button>
              ))}
            </div>

            {data?.jobs?.length === 0 && (
              <div
                style={{
                  textAlign: "center",
                  padding: "40px 0",
                  color: "var(--text-dim)",
                }}
              >
                {searching
                  ? "NO BOX JOBS MATCH YOUR SEARCH"
                  : selectedDate === todayStr
                    ? "NO BOX JOBS TODAY"
                    : "NO BOX JOBS ON THIS DAY"}
              </div>
            )}

            {data?.jobs?.map((j) => {
              const barColor = j.is_done
                ? "var(--green)"
                : j.priority === "URGENT"
                  ? "var(--red)"
                  : accent;

              return (
                <div
                  key={j.id}
                  style={{
                    background: j.is_done ? "var(--success-bg)" : "var(--bg2)",
                    border: "1px solid var(--border)",
                    borderLeft: `4px solid ${barColor}`,
                    borderRadius: 8,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    onClick={() => openJob(j)}
                    title="Click to view the full job card"
                    style={{
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--fm)",
                          fontSize: 18,
                          fontWeight: 800,
                          color: "var(--amber)",
                        }}
                      >
                        {j.job_no}
                        {j.priority === "URGENT" && (
                          <span
                            style={{
                              marginLeft: 8,
                              fontSize: 11,
                              color: "var(--red)",
                            }}
                          >
                            URGENT
                          </span>
                        )}
                      </span>

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          alignItems: "center",
                          flexWrap: "wrap",
                        }}
                      >
                        {/* Status badge - always visible, big for admin/supervisor */}
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: IS_PRIVILEGED ? 12 : 10,
                            fontWeight: 900,
                            padding: IS_PRIVILEGED ? "4px 12px" : "2px 8px",
                            borderRadius: 20,
                            letterSpacing: ".06em",
                            background: j.is_done
                              ? "var(--green)"
                              : "var(--danger-bg)",
                            color: j.is_done ? "#000" : "var(--red)",
                            border: `1px solid ${j.is_done ? "var(--green)" : "var(--red)"}`,
                          }}
                        >
                          {j.is_done ? (
                            <>
                              <Check size={IS_PRIVILEGED ? 14 : 11} /> COMPLETE
                            </>
                          ) : (
                            <>
                              <Clock size={IS_PRIVILEGED ? 14 : 11} /> NOT
                              COMPLETE
                            </>
                          )}
                        </span>
                        <span
                          style={{ fontSize: 12, color: "var(--text-dim)" }}
                        >
                          Delivery{" "}
                          {new Date(j.dele_date).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: "var(--text-pri)",
                      }}
                    >
                      {j.customer}
                      {j.couple_name ? ` / ${j.couple_name}` : ""}
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Chip
                        label="Box Type"
                        value={j.box_name}
                        accent={accent}
                      />
                      <Chip
                        label="Box Size"
                        value={j.box_size}
                        accent="#3b82f6"
                      />
                      {(searching || IS_PRIVILEGED) && (
                        <Chip
                          label="Entered"
                          value={fmtShort(j.created_at)}
                          accent="#888"
                        />
                      )}
                    </div>
                  </div>

                  {j.is_done ? (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: "var(--green)",
                        }}
                      >
                        DONE by {j.done_by} ·{" "}
                        {parseUTC(j.done_at).toLocaleString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Colombo",
                        })}
                      </span>
                      {canMark && (
                        <button
                          onClick={() => toggleDone(j)}
                          disabled={busyId === j.id}
                          style={{
                            padding: "5px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: "var(--bg3)",
                            color: "var(--text-sec)",
                            border: "1px solid var(--border)",
                          }}
                        >
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <Undo2 size={12} /> Undo
                          </span>
                        </button>
                      )}
                    </div>
                  ) : canMark ? (
                    <button
                      onClick={() => toggleDone(j)}
                      disabled={busyId === j.id}
                      style={{
                        padding: "11px 0",
                        background: busyId === j.id ? "var(--bg3)" : "#16a34a",
                        color: busyId === j.id ? "var(--text-dim)" : "#fff",
                        borderRadius: 8,
                        fontWeight: 800,
                        fontSize: 14,
                      }}
                    >
                      {busyId === j.id ? (
                        "Saving…"
                      ) : (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            justifyContent: "center",
                          }}
                        >
                          <Check size={16} /> MARK BOX DONE
                        </span>
                      )}
                    </button>
                  ) : (
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--red)",
                      }}
                    >
                      Waiting for the box maker to finish this box.
                    </div>
                  )}
                </div>
              );
            })}

            {data && data.pages > 1 && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ color: "var(--text-dim)" }}>
                  {page} / {data.pages}
                </span>
                <button
                  disabled={page === data.pages}
                  onClick={() => setPage((p) => p + 1)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </Shell>

      {showDone && (
        <BoxDoneHistoryModal
          onClose={() => setShowDone(false)}
          addToast={add}
          initialDate={todayStr}
        />
      )}

      {viewJob && (
        <JobCardViewModal
          job={viewJob}
          onClose={() => setViewJob(null)}
          addToast={add}
        />
      )}

      <ToastStack toasts={toasts} />
    </>
  );
}

// ── Manage: photographers (email notifications) ──────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function PhotographerCreateModal({ photographer, onClose, onSaved, addToast }) {
  const isMobile = useIsMobile();
  const isEdit = !!photographer; // ← must exist
  const [name, setName] = useState(photographer?.name || "");
  const [address, setAddress] = useState(photographer?.pronto_address || "");
  const [email, setEmail] = useState(photographer?.email || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const emailTrim = email.trim();
  const emailBad = emailTrim !== "" && !EMAIL_RE.test(emailTrim);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Photographer name is required.");
      return;
    }
    if (emailBad) {
      setError("Please enter a valid email address.");
      return;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await api.updatePhotographer(photographer.id, {
          name: name.trim(),
          pronto_address: address.trim(),
          email: emailTrim,
        });
        addToast?.(`✓ ${name.trim()} updated.`, "success");
      } else {
        await api.createPhotographer({
          name: name.trim(),
          pronto_address: address.trim() || undefined,
          email: emailTrim || undefined,
        });
        addToast?.(`✓ ${name.trim()} added.`, "success");
      }
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--overlay)",
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        zIndex: 9300,
      }}
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        autoComplete="off"
        style={{
          background: "var(--bg1)",
          border: "1px solid var(--border)",
          borderRadius: isMobile ? "16px 16px 0 0" : 12,
          padding: 24,
          width: "100%",
          maxWidth: 460,
          maxHeight: isMobile ? "92dvh" : "90vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-dim)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
              }}
            >
              Manage
            </div>
            <div
              style={{ fontSize: 18, fontWeight: 800, color: "var(--amber)" }}
            >
              {isEdit ? "Edit Photographer" : "New Photographer"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 12px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <div>
          <label>Photographer / Studio Name *</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Studio name"
            autoFocus
          />
        </div>

        <div>
          <label>
            Pronto Address{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional)
            </span>
          </label>
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            rows={4}
            placeholder={"Name,\nAddress,\nPhone"}
          />
        </div>

        <div>
          <label>
            Email{" "}
            <span style={{ color: "var(--text-dim)", fontWeight: 400 }}>
              (optional - album finished notices are sent here)
            </span>
          </label>
          <input
            type="text"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="studio@example.com"
            style={{ borderColor: emailBad ? "var(--red)" : undefined }}
          />
          {emailBad && (
            <div style={{ fontSize: 11, color: "var(--red)", marginTop: 4 }}>
              ⚠ This is not a valid email address.
            </div>
          )}
        </div>

        {error && (
          <div style={{ fontSize: 12, color: "var(--red)" }}>⚠ {error}</div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="submit"
            disabled={saving || !name.trim() || emailBad}
            style={{
              flex: 1,
              padding: "13px 0",
              background:
                saving || !name.trim() || emailBad
                  ? "var(--bg3)"
                  : "var(--amber)",
              color:
                saving || !name.trim() || emailBad ? "var(--text-dim)" : "#000",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            {saving ? "Saving…" : isEdit ? "✓ Save Changes" : "✓ Submit"}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "13px 18px",
              background: "var(--bg3)",
              color: "var(--text-sec)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontWeight: 700,
            }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function PhotographerMenu({ onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const itemStyle = {
    width: "100%",
    textAlign: "left",
    padding: "10px 14px",
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "transparent",
    border: "none",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  };

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Options"
        style={{
          padding: "6px 8px",
          background: open ? "var(--bg3)" : "transparent",
          color: "var(--text-sec)",
          border: "1px solid var(--border)",
          borderRadius: 6,
          display: "flex",
          alignItems: "center",
          minHeight: "unset",
        }}
      >
        <MoreVertical size={16} />
      </button>

      {open && (
        <div
          className="si"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            right: 0,
            minWidth: 140,
            background: "var(--bg1)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,.5)",
            padding: 4,
            zIndex: 60,
          }}
        >
          <button
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
            style={{ ...itemStyle, color: "var(--amber)" }}
          >
            <Pen size={14} /> Edit
          </button>
          <button
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            style={{ ...itemStyle, color: "var(--red)" }}
          >
            <Trash size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

function ManagePage() {
  const { toasts, add } = useToast();
  const isMobile = useIsMobile();
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState(null);

  const reload = useCallback(() => {
    api
      .photographers()
      .then(setIfChanged(setList))
      .catch((e) => add(e.message, "error"));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

    async function handleDelete(p) {
      
      if (
        !window.confirm(
          `Delete "${p.name}"?\n\nOld job cards are kept, but address auto-fill and finished-album emails will stop for this studio.`,
        )
      )
        return;
      try {
        await api.deletePhotographer(p.id);
        add(`Deleted ${p.name}`, "info");
        reload();
      } catch (err) {
        add(err.message, "error");
      }
    }

  const filtered = list.filter((p) => {
    const t = search.trim().toLowerCase();
    if (!t) return true;
    return (
      p.name.toLowerCase().includes(t) ||
      (p.email || "").toLowerCase().includes(t)
    );
  });

  return (
    <>
      <Shell title="MANAGE - PHOTOGRAPHERS" accent="var(--cyan)">
        {/* + Create, right aligned under the navigation bar */}
        {!IS_SUPERVISOR && (
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              marginBottom: 14,
            }}
          >
            <button
              onClick={() => setShowCreate(true)}
              style={{
                padding: isMobile ? "10px 16px" : "10px 20px",
                background: "var(--amber)",
                color: "#000",
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 14,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Plus size={16} /> Create
            </button>
          </div>
        )}

        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search photographer / email…"
        />

        {filtered.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "40px 0",
              color: "var(--text-dim)",
              fontFamily: "var(--fd)",
              letterSpacing: ".06em",
            }}
          >
            {search ? "NO MATCHING PHOTOGRAPHERS" : "NO PHOTOGRAPHERS YET"}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map((p) => (
              <div
                key={p.id}
                style={{
                  background: "var(--bg2)",
                  border: "1px solid var(--border)",
                  borderLeft: `4px solid ${p.email ? "var(--green)" : "var(--border)"}`,
                  borderRadius: 8,
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 800,
                      color: "var(--text-pri)",
                    }}
                  >
                    {p.name}
                  </span>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: p.email ? "var(--green)" : "var(--text-dim)",
                      }}
                    >
                      {p.email ? `✉ ${p.email}` : "No email"}
                    </span>
                    {!IS_SUPERVISOR && (
                      <PhotographerMenu
                        onEdit={() => setEditing(p)}
                        onDelete={() => handleDelete(p)}
                      />
                    )}
                  </div>
                </div>
                {p.pronto_address && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-sec)",
                      whiteSpace: "pre-line",
                    }}
                  >
                    {p.pronto_address}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Shell>

      {showCreate && (
        <PhotographerCreateModal
          onClose={() => setShowCreate(false)}
          onSaved={reload}
          addToast={add}
        />
      )}

      {editing && (
        <PhotographerCreateModal
          photographer={editing}
          onClose={() => setEditing(null)}
          onSaved={reload}
          addToast={add}
        />
      )}
      <ToastStack toasts={toasts} />
    </>
  );
}

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error, info) {
    reportClientError(error.message, (error.stack || "") + (info?.componentStack || ""));
  }
  render() {
    if (this.state.failed) {
      return (
        <div style={{ padding: 40, textAlign: "center", color: "#fff" }}>
          Something went wrong. Please refresh the page.
        </div>
      );
    }
    return this.props.children;
  }
}

// ── App root ──────────────────────────────────────────────────────────────────
export default function App() {
  const [route, setRoute] = useState(getPage());

  useEffect(() => {
    const handler = () => setRoute(getPage());
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

    useEffect(() => {
    const onErr = (e) => reportClientError(e.message, e.error?.stack);
    const onRej = (e) => reportClientError(e.reason?.message || e.reason, e.reason?.stack);
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);
    return () => {
      window.removeEventListener("error", onErr);
      window.removeEventListener("unhandledrejection", onRej);
    };
  }, []);

  const { page, dept } = route;
  if (page === "track") return <TrackPage />;

  return (
    <AppearanceProvider>
      <ErrorBoundary>
        <GlobalResponsiveStyles />
        <SnowEffect />
        {page === "entry" ? (
          <EntryPage />
        ) : page === "boxmaker" ? (
          <BoxMakerPage />
        ) : page === "manage" ? (
          <ManagePage />
        ) : page === "station" ? (
          <StationPage deptKey={dept} />
        ) : page === "damages" ? (
          <DamagesPage deptKey={dept} />
        ) : page === "papers" ? (
          <PapersPage />
        ) : page === "history" ? (
          <HistoryPage />
        ) : page === "date-fix" ? (
          <AdminDateFixPage />
        ) : page === "fix-jobcard" ? (
          <AdminFixJobCardPage />
        ) : page === "admin-chat" ? (
          <AdminChatPage
            Shell={Shell}
            useToast={useToast}
            ToastStack={ToastStack}
          />
        ) : (
          <DashboardPage />
        )}
      </ErrorBoundary>
    </AppearanceProvider>
  );
}
