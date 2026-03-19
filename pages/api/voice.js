import { detectIntent } from "../../lib/gemini";
import { textToSpeech } from "../../lib/murf";
import {
  recordSale, recordExpense, getCustomerHistory,
  getDailySummary, getWeeklyReport,
  recordUdhaar, recordUdhaarPayment, getUdhaarBalance
} from "../../lib/supabase";

const MESSAGES = {
  customerNotFound: {
    "hi-IN": (name) => `${name} नाम का कोई ग्राहक नहीं मिला। पहले उनका रिकॉर्ड बनाएं।`,
    "ta-IN": (name) => `${name} என்ற வாடிக்கையாளர் கிடைக்கவில்லை.`,
    "bn-IN": (name) => `${name} নামের কোনো গ্রাহক পাওয়া যায়নি।`,
    "te-IN": (name) => `${name} అనే కస్టమర్ కనుగొనబడలేదు.`,
    "mr-IN": (name) => `${name} नावाचा ग्राहक सापडला नाही.`,
    "gu-IN": (name) => `${name} નામનો ગ્રાહક મળ્યો નહીં.`,
    "en-IN": (name) => `No customer named ${name} was found.`,
  },
  customerHistory: {
    "hi-IN": (name, count, total) => `${name} के साथ ${count} लेन-देन हैं। कुल राशि: ₹${total}।`,
    "ta-IN": (name, count, total) => `${name} உடன் ${count} பரிவர்த்தனைகள். மொத்தம்: ₹${total}.`,
    "bn-IN": (name, count, total) => `${name} এর সাথে ${count}টি লেনদেন। মোট: ₹${total}।`,
    "te-IN": (name, count, total) => `${name} తో ${count} లావాదేవీలు. మొత్తం: ₹${total}.`,
    "mr-IN": (name, count, total) => `${name} सोबत ${count} व्यवहार. एकूण: ₹${total}.`,
    "gu-IN": (name, count, total) => `${name} સાથે ${count} વ્યવહારો. કુલ: ₹${total}.`,
    "en-IN": (name, count, total) => `${name} has ${count} transactions. Total amount: ₹${total}.`,
  },
  dailySummary: {
    "hi-IN": (s, e, p) => `आज की बिक्री ₹${s}, खर्च ₹${e}, मुनाफा ₹${p}।`,
    "ta-IN": (s, e, p) => `இன்று விற்பனை ₹${s}, செலவு ₹${e}, லாபம் ₹${p}.`,
    "bn-IN": (s, e, p) => `আজ বিক্রয় ₹${s}, খরচ ₹${e}, লাভ ₹${p}।`,
    "te-IN": (s, e, p) => `నేడు అమ్మకాలు ₹${s}, ఖర్చులు ₹${e}, లాభం ₹${p}.`,
    "mr-IN": (s, e, p) => `आज विक्री ₹${s}, खर्च ₹${e}, नफा ₹${p}.`,
    "gu-IN": (s, e, p) => `આજ વેચાણ ₹${s}, ખર્ચ ₹${e}, નફો ₹${p}.`,
    "en-IN": (s, e, p) => `Today's sales ₹${s}, expenses ₹${e}, profit ₹${p}.`,
  },
  weeklyReport: {
    "hi-IN": (count, s, p) => `इस हफ्ते ${count} बिक्री। कुल ₹${s}, मुनाफा ₹${p}।`,
    "ta-IN": (count, s, p) => `இந்த வாரம் ${count} விற்பனைகள். மொத்தம் ₹${s}, லாபம் ₹${p}.`,
    "bn-IN": (count, s, p) => `এই সপ্তাহে ${count}টি বিক্রয়। মোট ₹${s}, লাভ ₹${p}।`,
    "te-IN": (count, s, p) => `ఈ వారం ${count} అమ్మకాలు. మొత్తం ₹${s}, లాభం ₹${p}.`,
    "mr-IN": (count, s, p) => `या आठवड्यात ${count} विक्री. एकूण ₹${s}, नफा ₹${p}.`,
    "gu-IN": (count, s, p) => `આ અઠવાડિયે ${count} વેચાણ. કુલ ₹${s}, નફો ₹${p}.`,
    "en-IN": (count, s, p) => `This week: ${count} sales, total ₹${s}, profit ₹${p}.`,
  },
  udhaarGiven: {
    "hi-IN": (name, amount) => `${name} को ₹${amount} का उधार दर्ज हो गया।`,
    "ta-IN": (name, amount) => `${name} க்கு ₹${amount} கடன் பதிவு செய்யப்பட்டது.`,
    "bn-IN": (name, amount) => `${name} কে ₹${amount} উধার রেকর্ড হয়েছে।`,
    "te-IN": (name, amount) => `${name} కు ₹${amount} అప్పు నమోదు అయింది.`,
    "mr-IN": (name, amount) => `${name} ला ₹${amount} उधार नोंदवला.`,
    "gu-IN": (name, amount) => `${name} ને ₹${amount} નો ઉધાર નોંધાયો.`,
    "en-IN": (name, amount) => `Udhaar of ₹${amount} given to ${name} has been recorded.`,
  },
  udhaarPayment: {
    "hi-IN": (name, amount) => `${name} से ₹${amount} का भुगतान दर्ज हो गया।`,
    "ta-IN": (name, amount) => `${name} இடமிருந்து ₹${amount} பெற்றது பதிவு செய்யப்பட்டது.`,
    "bn-IN": (name, amount) => `${name} থেকে ₹${amount} পেমেন্ট রেকর্ড হয়েছে।`,
    "te-IN": (name, amount) => `${name} నుండి ₹${amount} చెల్లింపు నమోదు అయింది.`,
    "mr-IN": (name, amount) => `${name} कडून ₹${amount} पेमेंट नोंदवले.`,
    "gu-IN": (name, amount) => `${name} પાસેથી ₹${amount} નું પેમેન્ટ નોંધાયું.`,
    "en-IN": (name, amount) => `Payment of ₹${amount} from ${name} has been recorded.`,
  },
  udhaarBalanceFound: {
    "hi-IN": (name, balance) => `${name} पर ₹${balance} का उधार बाकी है।`,
    "ta-IN": (name, balance) => `${name} இன்னும் ₹${balance} கடன் தர வேண்டும்.`,
    "bn-IN": (name, balance) => `${name} এর কাছে ₹${balance} উধার বাকি আছে।`,
    "te-IN": (name, balance) => `${name} దగ్గర ₹${balance} అప్పు మిగిలి ఉంది.`,
    "mr-IN": (name, balance) => `${name} कडे ₹${balance} उधार बाकी आहे.`,
    "gu-IN": (name, balance) => `${name} પાસે ₹${balance} ઉધાર બાકી છે.`,
    "en-IN": (name, balance) => `${name} has a pending udhaar of ₹${balance}.`,
  },
  udhaarBalanceClear: {
    "hi-IN": (name) => `${name} का कोई उधार बाकी नहीं है। सब चुकता!`,
    "ta-IN": (name) => `${name} க்கு கடன் எதுவும் இல்லை. எல்லாம் தீர்ந்தது!`,
    "bn-IN": (name) => `${name} এর কোনো উধার বাকি নেই। সব পরিশোধ!`,
    "te-IN": (name) => `${name} కు అప్పు ఏమీ లేదు. అన్నీ తీర్చారు!`,
    "mr-IN": (name) => `${name} चा कोणताही उधार बाकी नाही. सर्व चुकते!`,
    "gu-IN": (name) => `${name} નો કોઈ ઉધાર બાકી નથી. બધું ચૂકવાઈ ગયું!`,
    "en-IN": (name) => `${name} has no pending udhaar. All cleared!`,
  },
  udhaarNotFound: {
    "hi-IN": (name) => `${name} का कोई उधार रिकॉर्ड नहीं मिला।`,
    "ta-IN": (name) => `${name} க்கு கடன் பதிவு எதுவும் இல்லை.`,
    "bn-IN": (name) => `${name} এর কোনো উধার রেকর্ড পাওয়া যায়নি।`,
    "te-IN": (name) => `${name} కు అప్పు రికార్డ్ ఏమీ కనుగొనబడలేదు.`,
    "mr-IN": (name) => `${name} चा कोणताही उधार रेकॉर्ड सापडला नाही.`,
    "gu-IN": (name) => `${name} નો કોઈ ઉધાર રેકોર્ડ મળ્યો નહીં.`,
    "en-IN": (name) => `No udhaar record found for ${name}.`,
  },
  error: {
    "hi-IN": "कुछ गलत हुआ। दोबारा कोशिश करें।",
    "ta-IN": "பிழை ஏற்பட்டது. மீண்டும் முயற்சிக்கவும்.",
    "bn-IN": "কিছু ভুল হয়েছে। আবার চেষ্টা করুন।",
    "te-IN": "ఏదో తప్పు జరిగింది. మళ్ళీ ప్రయత్నించండి.",
    "mr-IN": "काहीतरी चुकले. पुन्हा प्रयत्न करा.",
    "gu-IN": "કંઈક ખોટું થયું. ફરીથી પ્રયત્ન કરો.",
    "en-IN": "Something went wrong. Please try again.",
  }
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { transcript, languageCode } = req.body;
  if (!transcript || !languageCode) return res.status(400).json({ error: "Missing fields" });

  const lang = languageCode || "hi-IN";
  const msg = (key, ...args) => {
    const fn = MESSAGES[key]?.[lang] ?? MESSAGES[key]?.["hi-IN"];
    return typeof fn === "function" ? fn(...args) : fn;
  };

  try {
    const intentResponse = await detectIntent(transcript, lang);
    if (!intentResponse.success) return res.status(500).json({ error: "Could not understand" });

    const { intent, data } = intentResponse.result;
    let finalReply = "";

    if (intent === "RECORD_SALE") {
      await recordSale(data, lang);
      finalReply = intentResponse.result.reply;

    } else if (intent === "TRACK_EXPENSE") {
      await recordExpense(data, lang);
      finalReply = intentResponse.result.reply;

    } else if (intent === "CUSTOMER_HISTORY") {
      const customerName = data?.customerName || "Customer";
      const history = await getCustomerHistory(customerName);
      if (!history) {
        finalReply = msg("customerNotFound", customerName);
      } else {
        const total = history.transactions.reduce((sum, t) => sum + t.amount, 0);
        finalReply = msg("customerHistory", history.customer.name, history.transactions.length, total);
      }

    } else if (intent === "DAILY_SUMMARY") {
      const s = await getDailySummary();
      finalReply = msg("dailySummary", s.totalSales, s.totalExpenses, s.profit);

    } else if (intent === "VOICE_REPORT") {
      const r = await getWeeklyReport();
      finalReply = msg("weeklyReport", r.salesCount, r.totalSales, r.profit);

    } else if (intent === "UDHAAR_GIVEN") {
      const { customerName, amount, item } = data;
      await recordUdhaar(customerName, amount, item || null);
      finalReply = msg("udhaarGiven", customerName, amount);

    } else if (intent === "UDHAAR_PAYMENT") {
      const { customerName, amount } = data;
      await recordUdhaarPayment(customerName, amount);
      finalReply = msg("udhaarPayment", customerName, amount);

    } else if (intent === "UDHAAR_CHECK") {
      const { customerName } = data;
      const result = await getUdhaarBalance(customerName);
      if (!result) {
        finalReply = msg("udhaarNotFound", customerName);
      } else if (result.balance <= 0) {
        finalReply = msg("udhaarBalanceClear", result.customerName);
      } else {
        finalReply = msg("udhaarBalanceFound", result.customerName, result.balance);
      }

    } else {
      finalReply = intentResponse.result.reply || msg("error");
    }

    const tts = await textToSpeech(finalReply, lang);
    return res.status(200).json({
      success: true, intent, reply: finalReply,
      audio: tts.audio || null, language: lang
    });

  } catch (error) {
    console.error("Voice API error:", error.message);
    return res.status(500).json({ error: error.message, reply: msg("error") });
  }
}
