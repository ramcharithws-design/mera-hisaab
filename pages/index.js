import { useState, useRef, useEffect } from "react";
import { LANGUAGES, DEFAULT_LANGUAGE, UI_TEXT } from "../lib/languages";
import { supabase, getAllUdhaarSummary, getSalesByDate, getExpensesByDate } from "../lib/supabase";
import Head from "next/head";

// ─── Helper: format Date → "YYYY-MM-DD" for date input value ─────────────────
function toDateInputValue(date) {
  const d = date instanceof Date ? date : new Date(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export default function Home() {
  const [selectedLanguage, setSelectedLanguage] = useState(DEFAULT_LANGUAGE);
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [intent, setIntent] = useState("");
  const [ripple, setRipple] = useState(false);
  const [activeTab, setActiveTab] = useState("voice");

  // ── Per-tab date state — both default to today ──
  const todayStr = toDateInputValue(new Date());
  const [salesDate, setSalesDate] = useState(todayStr);
  const [expensesDate, setExpensesDate] = useState(todayStr);

  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [udhaarList, setUdhaarList] = useState([]);
  const [summary, setSummary] = useState({ totalSales: 0, totalExpenses: 0, profit: 0 });

  const recognitionRef = useRef(null);
  const audioRef = useRef(null);

  const t = (key) => UI_TEXT[selectedLanguage]?.[key] ?? UI_TEXT["hi-IN"][key] ?? key;

  // ── Fetch today's summary + udhaar on mount ──
  useEffect(() => { fetchSummaryAndUdhaar(); }, []);

  // ── Refetch sales when salesDate changes ──
  useEffect(() => { fetchSalesByDate(salesDate); }, [salesDate]);

  // ── Refetch expenses when expensesDate changes ──
  useEffect(() => { fetchExpensesByDate(expensesDate); }, [expensesDate]);

  const fetchSummaryAndUdhaar = async () => {
    // Always show today's summary in the top bar
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayISO = today.toISOString();
    const end = new Date(); end.setHours(23, 59, 59, 999);

    const { data: salesData } = await supabase.from("sales").select("amount")
      .gte("created_at", todayISO).lte("created_at", end.toISOString());
    const { data: expensesData } = await supabase.from("expenses").select("amount")
      .gte("created_at", todayISO).lte("created_at", end.toISOString());

    const totalSales = salesData?.reduce((sum, s) => sum + s.amount, 0) || 0;
    const totalExpenses = expensesData?.reduce((sum, e) => sum + e.amount, 0) || 0;
    setSummary({ totalSales, totalExpenses, profit: totalSales - totalExpenses });

    try {
      const udhaarData = await getAllUdhaarSummary();
      setUdhaarList(udhaarData || []);
    } catch (e) { console.error("Udhaar fetch error:", e.message); }
  };

  const fetchSalesByDate = async (dateStr) => {
    try {
      const data = await getSalesByDate(dateStr);
      setSales(data);
    } catch (e) { console.error("Sales fetch error:", e.message); }
  };

  const fetchExpensesByDate = async (dateStr) => {
    try {
      const data = await getExpensesByDate(dateStr);
      setExpenses(data);
    } catch (e) { console.error("Expenses fetch error:", e.message); }
  };

  const fetchAll = async () => {
    await fetchSummaryAndUdhaar();
    await fetchSalesByDate(salesDate);
    await fetchExpensesByDate(expensesDate);
    try {
      const udhaarData = await getAllUdhaarSummary();
      setUdhaarList(udhaarData || []);
    } catch (e) {}
  };

  const startRecording = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert("Please use Chrome browser."); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = selectedLanguage;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => { setIsRecording(true); setRipple(true); };
    recognition.onresult = async (event) => {
      const text = event.results[0][0].transcript;
      setTranscript(text);
      setIsRecording(false);
      setRipple(false);
      await processVoice(text);
    };
    recognition.onerror = () => { setIsRecording(false); setRipple(false); };
    recognition.onend = () => { setIsRecording(false); setRipple(false); };
    recognitionRef.current = recognition;
    recognition.start();
  };

  const stopRecording = () => {
    recognitionRef.current?.stop();
    setIsRecording(false);
    setRipple(false);
  };

  const processVoice = async (text) => {
    setIsProcessing(true);
    setReply(""); setIntent("");
    try {
      const response = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text, languageCode: selectedLanguage })
      });
      const data = await response.json();
      if (data.success) {
        setReply(data.reply);
        setIntent(data.intent);
        if (data.audio) {
          const audioSrc = `data:audio/mp3;base64,${data.audio}`;
          if (audioRef.current) { audioRef.current.src = audioSrc; audioRef.current.play(); }
        }
        await fetchAll();
      } else {
        setReply(t("errorGeneric"));
      }
    } catch (e) {
      setReply(t("errorGeneric"));
    } finally {
      setIsProcessing(false);
    }
  };

  const intentConfig = {
    RECORD_SALE:      { labelKey: "intentSale",         color: "#16a34a", bg: "#dcfce7", icon: "🛒" },
    TRACK_EXPENSE:    { labelKey: "intentExpense",       color: "#dc2626", bg: "#fee2e2", icon: "💸" },
    CUSTOMER_HISTORY: { labelKey: "intentCustomer",      color: "#7c3aed", bg: "#ede9fe", icon: "👤" },
    DAILY_SUMMARY:    { labelKey: "intentSummary",       color: "#d97706", bg: "#fef3c7", icon: "📊" },
    VOICE_REPORT:     { labelKey: "intentReport",        color: "#0369a1", bg: "#e0f2fe", icon: "📈" },
    UDHAAR_GIVEN:     { labelKey: "intentUdhaarGiven",   color: "#be185d", bg: "#fce7f3", icon: "📒" },
    UDHAAR_PAYMENT:   { labelKey: "intentUdhaarPayment", color: "#065f46", bg: "#d1fae5", icon: "💰" },
    UDHAAR_CHECK:     { labelKey: "intentUdhaarCheck",   color: "#92400e", bg: "#fef3c7", icon: "🔍" },
    UNKNOWN:          { labelKey: "intentUnknown",       color: "#6b7280", bg: "#f3f4f6", icon: "❓" }
  };

  const examples = UI_TEXT[selectedLanguage]?.examples ?? UI_TEXT["hi-IN"].examples;
  const exampleIcons = ["🛒", "💸", "📒", "💰", "🔍"];
  const formatTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const formatDate = (ts) => new Date(ts).toLocaleDateString([], { day: "2-digit", month: "short" });

  // ── Date display label ──
  const isToday = (dateStr) => dateStr === todayStr;
  const dateLabel = (dateStr) => isToday(dateStr) ? "Today" : new Date(dateStr).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });

  return (
    <>
      <Head>
        <title>Mera Hisaab — आपका व्यापार सहायक</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet" />
      </Head>
      <audio ref={audioRef} style={{ display: "none" }} />

      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #faf7f2; font-family: 'DM Sans', sans-serif; }
        .header {
          background: linear-gradient(135deg, #1a3a2a 0%, #2d5a3d 50%, #1a3a2a 100%);
          padding: 28px 24px 32px; text-align: center; position: relative; overflow: hidden;
        }
        .header::before {
          content: ''; position: absolute; top: -50%; left: -50%; width: 200%; height: 200%;
          background: radial-gradient(circle at 60% 40%, rgba(255,200,50,0.08) 0%, transparent 60%);
        }
        .header-badge {
          display: inline-block; background: rgba(255,200,50,0.15);
          border: 1px solid rgba(255,200,50,0.3); color: #fcd34d;
          font-size: 11px; font-weight: 600; letter-spacing: 2px; text-transform: uppercase;
          padding: 4px 14px; border-radius: 20px; margin-bottom: 12px;
        }
        .header h1 { font-family: 'Playfair Display', serif; font-size: 36px; color: #fff; margin-bottom: 6px; }
        .header h1 span { color: #fcd34d; }
        .header p { color: rgba(255,255,255,0.6); font-size: 13px; font-weight: 300; }
        .decorative-line { width: 60px; height: 2px; background: linear-gradient(90deg, transparent, #fcd34d, transparent); margin: 12px auto 0; }

        .summary-bar { background: #1a3a2a; padding: 16px 20px; display: flex; justify-content: space-around; }
        .summary-item { text-align: center; }
        .summary-value { font-size: 20px; font-weight: 600; color: #fff; }
        .summary-value.green { color: #4ade80; }
        .summary-value.red { color: #f87171; }
        .summary-value.yellow { color: #fcd34d; }
        .summary-label { font-size: 10px; color: rgba(255,255,255,0.5); text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }

        .tabs { display: flex; background: #fff; border-bottom: 1px solid #e5e7eb; position: sticky; top: 0; z-index: 10; }
        .tab {
          flex: 1; padding: 12px 4px; text-align: center; font-size: 12px; font-weight: 500;
          color: #9ca3af; cursor: pointer; border-bottom: 2px solid transparent;
          transition: all 0.2s; background: none; border-top: none; border-left: none;
          border-right: none; font-family: 'DM Sans', sans-serif;
        }
        .tab.active { color: #2d5a3d; border-bottom-color: #2d5a3d; }

        .container { max-width: 500px; margin: 0 auto; padding: 20px 16px 60px; }

        .lang-card, .mic-card, .response-card, .table-card, .examples-card {
          background: #fff; border-radius: 20px; padding: 20px; margin-bottom: 16px;
          box-shadow: 0 2px 20px rgba(0,0,0,0.06); border: 1px solid rgba(0,0,0,0.04);
        }
        .card-title {
          font-size: 11px; font-weight: 600; letter-spacing: 1.5px; color: #9ca3af;
          text-transform: uppercase; margin-bottom: 14px;
        }

        /* ── Date picker row ── */
        .date-row {
          display: flex; align-items: center; justify-content: space-between;
          margin-bottom: 16px; gap: 10px;
        }
        .date-label {
          font-size: 13px; font-weight: 600; color: #1f2937; white-space: nowrap;
        }
        .date-label .date-tag {
          display: inline-block; font-size: 11px; font-weight: 600;
          background: #dcfce7; color: #166534; padding: 2px 10px;
          border-radius: 20px; margin-left: 6px;
        }
        .date-label .date-tag.other {
          background: #e0f2fe; color: #0369a1;
        }
        .date-input-wrap { display: flex; align-items: center; gap: 6px; }
        .date-input {
          border: 1.5px solid #e5e7eb; border-radius: 10px;
          padding: 7px 10px; font-size: 13px; font-family: 'DM Sans', sans-serif;
          color: #1f2937; background: #fafafa; cursor: pointer;
          outline: none; transition: border-color 0.2s;
        }
        .date-input:focus { border-color: #2d5a3d; }
        .today-btn {
          font-size: 11px; font-weight: 600; color: #2d5a3d;
          background: #f0fdf4; border: 1px solid #bbf7d0;
          border-radius: 8px; padding: 6px 10px; cursor: pointer;
          font-family: 'DM Sans', sans-serif; white-space: nowrap;
          transition: all 0.2s;
        }
        .today-btn:hover { background: #dcfce7; }
        .today-btn:disabled { opacity: 0.4; cursor: default; }

        /* ── Date summary strip ── */
        .date-summary {
          display: flex; gap: 8px; margin-bottom: 14px;
        }
        .date-summary-item {
          flex: 1; text-align: center; padding: 8px 4px;
          background: #f9fafb; border-radius: 12px;
          border: 1px solid #f3f4f6;
        }
        .date-summary-val { font-size: 15px; font-weight: 700; }
        .date-summary-val.green { color: #16a34a; }
        .date-summary-val.red { color: #dc2626; }
        .date-summary-lbl { font-size: 10px; color: #9ca3af; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.5px; }

        .lang-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .lang-btn {
          padding: 10px 8px; border-radius: 12px; border: 1.5px solid #e5e7eb;
          background: #fafafa; cursor: pointer; text-align: center;
          transition: all 0.2s; font-family: 'DM Sans', sans-serif;
        }
        .lang-btn.active { border-color: #2d5a3d; background: linear-gradient(135deg, #f0fdf4, #dcfce7); }
        .lang-native { font-size: 15px; font-weight: 600; color: #1f2937; display: block; }
        .lang-english { font-size: 11px; color: #9ca3af; display: block; margin-top: 2px; }
        .lang-btn.active .lang-native { color: #166534; }

        .mic-card { text-align: center; position: relative; overflow: hidden; }
        .mic-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
          background: linear-gradient(90deg, #2d5a3d, #fcd34d, #2d5a3d);
        }
        .mic-wrapper { position: relative; display: inline-block; margin-bottom: 20px; }
        .ripple {
          position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
          width: 120px; height: 120px; border-radius: 50%;
          background: rgba(45,90,61,0.15); animation: rippleAnim 1.5s ease-out infinite;
        }
        .ripple2 { animation-delay: 0.5s; background: rgba(45,90,61,0.08); }
        @keyframes rippleAnim {
          0% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
          100% { transform: translate(-50%, -50%) scale(2.5); opacity: 0; }
        }
        .mic-btn {
          width: 110px; height: 110px; border-radius: 50%; border: none; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          position: relative; z-index: 1; transition: all 0.3s;
          background: linear-gradient(135deg, #2d5a3d, #1a3a2a);
          box-shadow: 0 8px 32px rgba(45,90,61,0.4);
        }
        .mic-btn.recording { background: linear-gradient(135deg, #dc2626, #991b1b); box-shadow: 0 8px 32px rgba(220,38,38,0.4); transform: scale(1.05); }
        .mic-btn.processing { background: linear-gradient(135deg, #6b7280, #4b5563); }
        .mic-status { font-size: 16px; font-weight: 500; color: #1f2937; margin-bottom: 6px; }
        .mic-sublabel { font-size: 12px; color: #9ca3af; }
        .mic-sublabel span { color: #2d5a3d; font-weight: 500; }

        .response-card { animation: slideUp 0.3s ease; }
        @keyframes slideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .you-said-label { font-size: 10px; font-weight: 600; letter-spacing: 1.5px; color: #9ca3af; text-transform: uppercase; margin-bottom: 6px; }
        .you-said-text { font-size: 14px; color: #6b7280; font-style: italic; margin-bottom: 14px; }
        .intent-badge {
          display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600;
          padding: 5px 12px; border-radius: 20px; margin-bottom: 12px;
        }
        .reply-text { font-size: 16px; color: #1f2937; line-height: 1.6; }

        .data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .data-table th {
          text-align: left; padding: 8px 10px; font-size: 10px; font-weight: 600;
          letter-spacing: 1px; color: #9ca3af; text-transform: uppercase; border-bottom: 1px solid #f3f4f6;
        }
        .data-table td { padding: 10px 10px; border-bottom: 1px solid #f9fafb; color: #1f2937; vertical-align: middle; }
        .data-table tr:last-child td { border-bottom: none; }
        .data-table tr:hover td { background: #fafaf9; }
        .amount-green { color: #16a34a; font-weight: 600; }
        .amount-red { color: #dc2626; font-weight: 600; }
        .amount-pink { color: #be185d; font-weight: 600; }
        .empty-state { text-align: center; padding: 30px; color: #9ca3af; font-size: 14px; white-space: pre-line; }
        .time-badge { font-size: 11px; color: #9ca3af; background: #f3f4f6; padding: 2px 8px; border-radius: 10px; }

        .udhaar-name { font-weight: 600; color: #1f2937; }
        .udhaar-pending-badge { display: inline-block; font-size: 12px; font-weight: 700; color: #be185d; background: #fce7f3; padding: 3px 10px; border-radius: 20px; }
        .udhaar-clear-badge { display: inline-block; font-size: 12px; font-weight: 600; color: #065f46; background: #d1fae5; padding: 3px 10px; border-radius: 20px; }
        .udhaar-total-row { background: #faf7f2; font-weight: 600; border-top: 2px solid #e5e7eb !important; }
        .udhaar-total-label { font-size: 12px; color: #6b7280; }

        .examples-card { background: linear-gradient(135deg, #1a3a2a, #2d5a3d); }
        .examples-title { font-size: 11px; font-weight: 600; letter-spacing: 1.5px; color: #4ade80; text-transform: uppercase; margin-bottom: 14px; }
        .example-item {
          display: flex; align-items: flex-start; gap: 10px; padding: 8px 0;
          border-bottom: 1px solid rgba(255,255,255,0.06);
          font-size: 13px; color: rgba(255,255,255,0.75); line-height: 1.4;
        }
        .example-item:last-child { border-bottom: none; }

        .footer { text-align: center; font-size: 11px; color: #d1d5db; padding: 0 16px; letter-spacing: 0.5px; }
        .footer span { color: #2d5a3d; font-weight: 600; }

        .refresh-btn {
          float: right; background: none; border: 1px solid #e5e7eb; border-radius: 8px;
          padding: 4px 10px; font-size: 11px; color: #6b7280; cursor: pointer;
          font-family: 'DM Sans', sans-serif;
        }
        .refresh-btn:hover { background: #f9fafb; }
      `}</style>

      <div className="header">
        <div className="header-badge">{t("headerBadge")}</div>
        <h1>मेरा <span>हिसाब</span></h1>
        <p>{t("tagline")}</p>
        <div className="decorative-line" />
      </div>

      {/* Summary bar always shows TODAY */}
      <div className="summary-bar">
        <div className="summary-item">
          <div className="summary-value green">₹{summary.totalSales}</div>
          <div className="summary-label">{t("sales")}</div>
        </div>
        <div className="summary-item">
          <div className="summary-value red">₹{summary.totalExpenses}</div>
          <div className="summary-label">{t("expenses")}</div>
        </div>
        <div className="summary-item">
          <div className="summary-value yellow">₹{summary.profit}</div>
          <div className="summary-label">{t("profit")}</div>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab ${activeTab === "voice" ? "active" : ""}`} onClick={() => setActiveTab("voice")}>🎙️ {t("tabVoice")}</button>
        <button className={`tab ${activeTab === "sales" ? "active" : ""}`} onClick={() => setActiveTab("sales")}>🛒 {t("tabSales")}</button>
        <button className={`tab ${activeTab === "expenses" ? "active" : ""}`} onClick={() => setActiveTab("expenses")}>💸 {t("tabExpenses")}</button>
        <button className={`tab ${activeTab === "udhaar" ? "active" : ""}`} onClick={() => setActiveTab("udhaar")}>📒 {t("tabUdhaar")}</button>
      </div>

      <div className="container">

        {/* ── Voice Tab ── */}
        {activeTab === "voice" && (
          <>
            <div className="lang-card">
              <div className="card-title">{t("selectLanguage")}</div>
              <div className="lang-grid">
                {Object.entries(LANGUAGES).map(([code, lang]) => (
                  <button key={code} className={`lang-btn ${selectedLanguage === code ? "active" : ""}`} onClick={() => setSelectedLanguage(code)}>
                    <span className="lang-native">{lang.label}</span>
                    <span className="lang-english">{lang.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mic-card">
              <div className="mic-wrapper">
                {(isRecording || ripple) && (<><div className="ripple" /><div className="ripple ripple2" /></>)}
                <button
                  className={`mic-btn ${isRecording ? "recording" : ""} ${isProcessing ? "processing" : ""}`}
                  onMouseDown={startRecording} onMouseUp={stopRecording}
                  onTouchStart={startRecording} onTouchEnd={stopRecording}
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="2" strokeDasharray="40" strokeDashoffset="10">
                        <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/>
                      </circle>
                    </svg>
                  ) : (
                    <svg width="38" height="38" viewBox="0 0 24 24" fill="none">
                      <rect x="9" y="2" width="6" height="12" rx="3" fill="white"/>
                      <path d="M5 10a7 7 0 0 0 14 0" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                      <line x1="12" y1="19" x2="12" y2="22" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                      <line x1="8" y1="22" x2="16" y2="22" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  )}
                </button>
              </div>
              <div className="mic-status">
                {isRecording ? `🎙️ ${t("listening")}` : isProcessing ? `⏳ ${t("processing")}` : t("holdToSpeak")}
              </div>
              <div className="mic-sublabel">
                <span>{LANGUAGES[selectedLanguage]?.label} {LANGUAGES[selectedLanguage]?.name}</span> {t("selected")}
              </div>
            </div>

            {reply && (
              <div className="response-card">
                {transcript && (<><div className="you-said-label">{t("youSaid")}</div><div className="you-said-text">"{transcript}"</div></>)}
                {intent && intentConfig[intent] && (
                  <div className="intent-badge" style={{ background: intentConfig[intent].bg, color: intentConfig[intent].color }}>
                    <span>{intentConfig[intent].icon}</span>
                    <span>{t(intentConfig[intent].labelKey)}</span>
                  </div>
                )}
                <div className="reply-text">{reply}</div>
              </div>
            )}

            <div className="examples-card">
              <div className="examples-title">{t("examplesTitle")}</div>
              {examples.map((ex, i) => (
                <div key={i} className="example-item">
                  <span>{exampleIcons[i] || "💬"}</span><span>{ex}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* ── Sales Tab ── */}
        {activeTab === "sales" && (
          <div className="table-card">
            <div className="card-title">
              {t("tabSales")}
              <button className="refresh-btn" onClick={() => fetchSalesByDate(salesDate)}>{t("refresh")}</button>
            </div>

            {/* Date picker */}
            <div className="date-row">
              <div className="date-label">
                {dateLabel(salesDate)}
                <span className={`date-tag ${isToday(salesDate) ? "" : "other"}`}>
                  {isToday(salesDate) ? "Today" : "Custom"}
                </span>
              </div>
              <div className="date-input-wrap">
                <input
                  type="date"
                  className="date-input"
                  value={salesDate}
                  max={todayStr}
                  onChange={(e) => setSalesDate(e.target.value)}
                />
                <button
                  className="today-btn"
                  disabled={isToday(salesDate)}
                  onClick={() => setSalesDate(todayStr)}
                >Today</button>
              </div>
            </div>

            {/* Mini summary for selected date */}
            {sales.length > 0 && (
              <div className="date-summary">
                <div className="date-summary-item">
                  <div className="date-summary-val green">₹{sales.reduce((s, r) => s + r.amount, 0)}</div>
                  <div className="date-summary-lbl">Total</div>
                </div>
                <div className="date-summary-item">
                  <div className="date-summary-val" style={{ color: "#2d5a3d" }}>{sales.length}</div>
                  <div className="date-summary-lbl">Entries</div>
                </div>
              </div>
            )}

            {sales.length === 0 ? (
              <div className="empty-state">🛒 {isToday(salesDate) ? t("noSales") : `No sales on ${dateLabel(salesDate)}`}</div>
            ) : (
              <table className="data-table">
                <thead><tr><th>{t("colItem")}</th><th>{t("colQty")}</th><th>{t("colAmount")}</th><th>{t("colTime")}</th></tr></thead>
                <tbody>
                  {sales.map((sale, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 500 }}>{sale.item}</td>
                      <td>{sale.quantity ? `${sale.quantity} ${sale.unit || ""}` : "—"}</td>
                      <td className="amount-green">₹{sale.amount}</td>
                      <td><span className="time-badge">{formatTime(sale.created_at)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── Expenses Tab ── */}
        {activeTab === "expenses" && (
          <div className="table-card">
            <div className="card-title">
              {t("tabExpenses")}
              <button className="refresh-btn" onClick={() => fetchExpensesByDate(expensesDate)}>{t("refresh")}</button>
            </div>

            {/* Date picker */}
            <div className="date-row">
              <div className="date-label">
                {dateLabel(expensesDate)}
                <span className={`date-tag ${isToday(expensesDate) ? "" : "other"}`}>
                  {isToday(expensesDate) ? "Today" : "Custom"}
                </span>
              </div>
              <div className="date-input-wrap">
                <input
                  type="date"
                  className="date-input"
                  value={expensesDate}
                  max={todayStr}
                  onChange={(e) => setExpensesDate(e.target.value)}
                />
                <button
                  className="today-btn"
                  disabled={isToday(expensesDate)}
                  onClick={() => setExpensesDate(todayStr)}
                >Today</button>
              </div>
            </div>

            {/* Mini summary for selected date */}
            {expenses.length > 0 && (
              <div className="date-summary">
                <div className="date-summary-item">
                  <div className="date-summary-val red">₹{expenses.reduce((s, r) => s + r.amount, 0)}</div>
                  <div className="date-summary-lbl">Total</div>
                </div>
                <div className="date-summary-item">
                  <div className="date-summary-val" style={{ color: "#dc2626" }}>{expenses.length}</div>
                  <div className="date-summary-lbl">Entries</div>
                </div>
              </div>
            )}

            {expenses.length === 0 ? (
              <div className="empty-state">💸 {isToday(expensesDate) ? t("noExpenses") : `No expenses on ${dateLabel(expensesDate)}`}</div>
            ) : (
              <table className="data-table">
                <thead><tr><th>{t("colItem")}</th><th>{t("colAmount")}</th><th>{t("colTime")}</th></tr></thead>
                <tbody>
                  {expenses.map((expense, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 500 }}>{expense.item}</td>
                      <td className="amount-red">₹{expense.amount}</td>
                      <td><span className="time-badge">{formatTime(expense.created_at)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── Udhaar Tab ── */}
        {activeTab === "udhaar" && (
          <div className="table-card">
            <div className="card-title">
              {t("udhaarTitle")}
              <button className="refresh-btn" onClick={fetchAll}>{t("refresh")}</button>
            </div>
            {udhaarList.length === 0 ? (
              <div className="empty-state">📒 {t("noUdhaar")}</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr><th>{t("colCustomer")}</th><th>{t("colPending")}</th><th>{t("colLastEntry")}</th></tr>
                </thead>
                <tbody>
                  {udhaarList.map((u, i) => (
                    <tr key={i}>
                      <td className="udhaar-name">{u.customerName}</td>
                      <td>
                        {u.balance > 0
                          ? <span className="udhaar-pending-badge">₹{u.balance}</span>
                          : <span className="udhaar-clear-badge">{t("udhaarClear")}</span>
                        }
                      </td>
                      <td><span className="time-badge">{formatDate(u.lastEntry)}</span></td>
                    </tr>
                  ))}
                </tbody>
                {udhaarList.length > 1 && (
                  <tfoot>
                    <tr className="udhaar-total-row">
                      <td className="udhaar-total-label">{t("colPending")} ({udhaarList.length})</td>
                      <td className="amount-pink">₹{udhaarList.reduce((sum, u) => sum + u.balance, 0)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        )}

        <div className="footer">
          Powered by <span>Groq AI</span> • <span>Murf Falcon</span> • <span>Supabase</span>
        </div>
      </div>
    </>
  );
}
