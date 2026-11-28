import { safeCopyToClipboard } from '@/utils/clipboard';
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  History,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ShieldCheck,
  QrCode,
  UserCheck,
  FileText,
  Building,
  Building2,
  FolderTree,
  MapPin,
  Home,
  Bell,
  Settings,
  Users,
  RefreshCw,
  Copy,
  Check,
  Eye,
  EyeOff,
  X,
  Tag,
  Hash,
  Truck,
  DollarSign,
  AlertCircle,
  Calendar,
  Layers,
  Sparkles,
  Lock,
  KeyRound
} from "lucide-react";
import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { NotificationDropdown } from "@/components/NotificationDropdown";
import { MobileMenu } from "@/components/MobileMenu";
import { toast } from "sonner";

const REQUIRED_TRACKING_PASSWORD = "gmqaBhK6@90";

const SECTION_LABELS: Record<string, string> = {
  cfo: "CFO Office",
  cia: "CIA",
  budget: "Budget Section",
  pension: "Pension Section",
  fund: "Fund Section",
  internal_audit_1: "Internal Audit-1",
  director_account: "Director Account",
  director_finance: "Director Finance",
  director_it: "Director IT",
  sub_cfo: "Asst. CFO",
  books: "Book Section",
  establishment: "Establishment",
  director_audit: "Director Audit",
  internal_audit_2: "Internal Audit-2",
  law_department: "Law Department",
  chro: "CHRO",
  md_office: "MD Office",
};

const getSectionName = (sec?: string | null) => {
  if (!sec) return "Pending Processing";
  const lower = sec.toLowerCase().trim();
  return SECTION_LABELS[lower] || sec.toUpperCase();
};

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
};

const formatTime = (dateStr?: string | null) => {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};

export default function PublicTracking() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Authentication State with Session Persistence
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("kwsc_tracking_auth") === "true";
    } catch {
      return false;
    }
  });
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const diaryNo = params.diaryNo || searchParams.get("diary") || "";
  const receivingNo = params["*"] || searchParams.get("receiving") || searchParams.get("code") || "";
  const genericQuery = searchParams.get("q") || "";

  const handleUnlock = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (passwordInput.trim() === REQUIRED_TRACKING_PASSWORD) {
      setIsAuthenticated(true);
      setPasswordError("");
      try {
        sessionStorage.setItem("kwsc_tracking_auth", "true");
      } catch {}
      toast.success("Security verified! Loading file details...");
    } else {
      setPasswordError("Incorrect password. Please enter the correct password.");
    }
  };

  const fetchRecord = async () => {
    setLoading(true);
    try {
      const rawA = decodeURIComponent(diaryNo || "").trim();
      const rawB = decodeURIComponent(receivingNo || "").trim();
      const rawQ = decodeURIComponent(genericQuery || "").trim();

      const candidateSet = new Set<string>();
      [rawA, rawB, rawQ].forEach((v) => {
        if (!v) return;
        candidateSet.add(v);
        candidateSet.add(v.replace(/CF0-/gi, "CFO-"));
        candidateSet.add(v.replace(/CFO-/gi, "CF0-"));
        candidateSet.add(v.replace(/\s+/g, ""));
      });

      const candidates = Array.from(candidateSet).filter((t) => t.length > 0);

      let foundData: any = null;

      if (candidates.length > 0) {
        // 1. First attempt: Query Supabase
        try {
          const termsString = candidates.map((c) => `"${c}"`).join(",");
          const { data, error } = await supabase
            .from("file_tracking_records" as any)
            .select("*")
            .or(
              `cfo_diary_number.in.(${termsString}),receiving_number.in.(${termsString}),tracking_id.in.(${termsString})`
            )
            .order("created_at", { ascending: false })
            .limit(1);

          if (!error && data && data.length > 0) {
            foundData = data[0];
          }
        } catch (dbErr) {
          console.warn("Supabase fetch failed, trying local DB fallback:", dbErr);
        }

        // 2. Fallback to local Dexie IndexedDB if offline or not in Supabase
        if (!foundData) {
          try {
            for (const cand of candidates) {
              const localRec =
                (await db.records.where("receiving_number").equals(cand).first()) ||
                (await db.records.where("cfo_diary_number").equals(cand).first()) ||
                (await db.records.where("tracking_id").equals(cand).first());
              if (localRec) {
                foundData = localRec;
                break;
              }
            }
          } catch (dexieErr) {
            console.warn("Dexie lookup failed:", dexieErr);
          }
        }
      }

      if (foundData) {
        // Collect document photos
        let docImages: string[] = [];
        if (Array.isArray(foundData.file_images) && foundData.file_images.length > 0) {
          docImages = foundData.file_images.filter(Boolean);
        } else if (foundData.file_image) {
          docImages = [foundData.file_image];
        }

        setRecord({
          cfo_diary_number: foundData.cfo_diary_number || diaryNo,
          receiving_number: foundData.receiving_number || receivingNo,
          tracking_id: foundData.tracking_id || "",
          subject: foundData.subject || "No Subject Provided",
          mainCategory: foundData.main_category || "",
          subCategory: foundData.sub_category || "",
          status: foundData.status || "In-Process",
          amount: Number(foundData.amount) || 0,
          gross_amount: Number(foundData.gross_amount) || 0,
          deduction: Number(foundData.deduction) || 0,
          forward_to: foundData.mark_to || "",
          additional_mark_to: foundData.additional_mark_to || "",
          handover_person_name: foundData.handover_person_name || "",
          file_purpose: foundData.file_purpose || "",
          received_from: foundData.received_from || "",
          vendor_number: foundData.vendor_number || "",
          remarks: foundData.remarks || "",
          registration_date: foundData.created_at || foundData.registration_date,
          outward_date: foundData.outward_date,
          print_date: foundData.print_date,
          inward_date: foundData.inward_date,
          date_of_sign: foundData.date_of_sign,
          department_number: foundData.employee_number || foundData.department_number || "",
          budget_code: foundData.budget_code || "",
          sub_budget_head: foundData.sub_budget_head || "",
          voucher_code: foundData.voucher_code || "",
          vehicle_no: foundData.vehicle_no || "",
          file_images: docImages,
          history: Array.isArray(foundData.history) ? foundData.history : [],
        });
      } else {
        setRecord(null);
      }
    } catch (err) {
      console.error("Error loading public record:", err);
      setRecord(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    fetchRecord();
  }, [diaryNo, receivingNo, genericQuery, isAuthenticated]);

  const handleCopyLink = () => {
    safeCopyToClipboard(window.location.href);
    setCopied(true);
    toast.success("Tracking link copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  const EXPO_OUT = [0.16, 1, 0.3, 1] as any;

  // ── Password Protection Lock Screen ──
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-100 to-slate-200 flex items-center justify-center p-4 font-sans">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: EXPO_OUT }}
          className="w-full max-w-sm bg-white p-7 rounded-[2.5rem] shadow-2xl border border-slate-200/80 text-center relative overflow-hidden"
        >
          {/* Top blue glow line */}
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500" />

          {/* Security Icon */}
          <div className="w-16 h-16 bg-blue-50 border border-blue-100 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-inner text-blue-600">
            <Lock className="w-8 h-8 text-blue-600 stroke-[2.2]" />
          </div>

          <h2 className="text-xl font-black text-slate-900 tracking-tight mb-1">
            Protected File Record
          </h2>
          <p className="text-xs font-semibold text-slate-500 mb-5">
            Enter authorized security password to access live file details
          </p>

          {/* Quick Info Pill */}
          {(diaryNo || receivingNo) && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 mb-5 font-mono text-[11px] font-bold text-slate-700 flex justify-around">
              {diaryNo && <span>Diary: <strong className="text-blue-700">{diaryNo}</strong></span>}
              {receivingNo && <span>Receiving: <strong className="text-emerald-700">{receivingNo}</strong></span>}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Enter Password"
                value={passwordInput}
                autoFocus
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError("");
                }}
                className="w-full h-12 bg-slate-50 border-2 border-slate-200 rounded-2xl px-4 pr-11 text-center font-bold text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-600 focus:bg-white transition-all text-sm tracking-wide font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {passwordError && (
              <p className="text-xs font-bold text-red-600 bg-red-50 p-2 rounded-xl border border-red-200 animate-shake">
                {passwordError}
              </p>
            )}

            <Button
              type="submit"
              className="w-full h-12 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-black rounded-2xl uppercase tracking-wider text-xs shadow-lg shadow-blue-600/30 transition-all font-mono gap-2"
            >
              <KeyRound className="w-4 h-4" />
              Unlock Details
            </Button>
          </form>

          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-6 font-mono">
            KW&amp;SC Official File Tracking
          </p>
        </motion.div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-black uppercase tracking-widest text-slate-500 font-mono">
          Fetching Live File Details...
        </p>
      </div>
    );
  }

  if (!record) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md bg-white p-8 rounded-[2rem] shadow-xl border border-slate-200 text-center">
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-200">
            <AlertCircle className="w-8 h-8 text-amber-600" />
          </div>
          <h2 className="text-xl font-black text-slate-900 mb-2">Record Not Found</h2>
          <p className="text-sm font-medium text-slate-500 mb-4">
            Could not find file tracking record for:
          </p>
          <div className="bg-slate-100 rounded-xl p-3 mb-6 font-mono text-xs font-bold text-slate-700 break-all space-y-1">
            {diaryNo && <div>CFO Diary: <span className="text-blue-600">{diaryNo}</span></div>}
            {receivingNo && <div>Receiving No: <span className="text-emerald-600">{receivingNo}</span></div>}
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => navigate("/track")}
              className="flex-1 rounded-xl font-bold text-xs"
            >
              Search Again
            </Button>
            <Button
              onClick={fetchRecord}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const historyList = record.history || [];

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 font-sans pb-16 antialiased">
      {/* Top Mobile Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate("/track")}
              className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-black tracking-tight text-blue-900">
                  KW&SC
                </span>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono">
                  ONE-WINDOW
                </span>
              </div>
              <p className="text-[10px] font-bold text-emerald-600 flex items-center gap-1 uppercase tracking-wider font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Tracking Token
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleCopyLink}
              title="Copy tracking link"
              className="w-9 h-9 rounded-xl text-slate-600 hover:bg-slate-100"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={fetchRecord}
              title="Refresh status"
              className="w-9 h-9 rounded-xl text-slate-600 hover:bg-slate-100"
            >
              <RefreshCw className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Container: Document Photos Only */}
      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-4">
        {/* Compact File Reference Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EXPO_OUT }}
          className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/80 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-4 font-mono text-xs">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">CFO Diary No</span>
              <strong className="text-blue-700 font-black">{record.cfo_diary_number || "—"}</strong>
            </div>
            <div className="h-6 w-px bg-slate-200" />
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Receiving No</span>
              <strong className="text-emerald-700 font-black">{record.receiving_number || "—"}</strong>
            </div>
          </div>
          <Badge className="bg-sky-50 text-sky-700 border-sky-200 text-[10px] font-black uppercase tracking-wider font-mono">
            Document Photos ({record.file_images?.length || 0})
          </Badge>
        </motion.div>

        {/* Document Photos Gallery */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: EXPO_OUT }}
          className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 space-y-4"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-sky-50 flex items-center justify-center text-sky-600">
                <Eye className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider font-mono">
                Document Photos ({record.file_images?.length || 0})
              </h3>
            </div>
            {record.file_images && record.file_images.length > 0 && (
              <span className="text-[10px] font-bold text-slate-400 font-mono">Tap photo to zoom</span>
            )}
          </div>

          {record.file_images && record.file_images.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {record.file_images.map((imgUrl: string, idx: number) => (
                <div
                  key={idx}
                  onClick={() => setPreviewImage(imgUrl)}
                  className="group relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer shadow-sm hover:shadow-md transition-shadow"
                >
                  <img
                    src={imgUrl}
                    alt={`Document Photo ${idx + 1}`}
                    className="w-full h-64 object-contain bg-slate-950/5 group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                    <Eye className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-md" />
                  </div>
                  <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[10px] px-2 py-0.5 rounded-md font-mono font-bold">
                    Photo #{idx + 1}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-slate-400 font-mono text-xs">
              <FileText className="w-10 h-10 mx-auto mb-2 opacity-30 text-slate-500" />
              No document photos uploaded for this file.
            </div>
          )}
        </motion.div>
      </main>

      {/* Full-Screen Image Lightbox Modal */}
      <AnimatePresence>
        {previewImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 backdrop-blur-sm"
          >
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={previewImage}
              alt="Full Preview"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[90vh] object-contain rounded-2xl shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
