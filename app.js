/**
 * ============================================================================
 * HỆ THỐNG E-LEARNING TRIẾT HỌC MÁC - LÊNIN (PHI1001)
 * File: app.js (ES Module)
 * Chức năng đầy đủ 100%:
 *   1. Kết nối trực tiếp Firebase Authentication & Cloud Firestore qua ./firebase-config.js và ./auth.js.
 *   2. Auth Guard: Tự động chuyển hướng về ./index.html nếu chưa đăng nhập; hiển thị tên thật,
 *      email và ảnh đại diện Google của người học (tương thích https://tuhoctriethoc.pages.dev & localhost).
 *   3. Đồng bộ dữ liệu động 100% từ ./data.json (Object.keys(data.lessons).length).
 *   4. Native Web Slide Viewer sử dụng Mozilla PDF.js (v3.11.174 UMD) render trên <canvas> + Smart Cache.
 *   5. Phòng luyện tập Trắc nghiệm (tự động lưu điểm lên Firestore) & Tự luận chấm bằng Gemini API.
 * ============================================================================
 */

import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  collection,
  query,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import {
  CURRICULUM_CHAPTERS,
  initAuthStateObserver,
  logoutStudent,
  deleteStudentAccount,
  fetchStudentProgress,
  saveQuizProgressToFirestore,
  saveEssayProgressToFirestore,
  saveCompletedLessonsToFirestore,
  showFriendlyBanner,
  getFreshFirebaseIdToken,
  fetchStudentProfile,
  saveStudentMajorToFirestore,
  loadAiChatHistoryFromFirestore,
  saveAiChatHistoryToFirestore,
  loadProgressionStateFromFirestore,
  saveProgressionStateToFirestore,
  subscribeCommunityMessages,
  sendCommunityMessage,
  deleteCommunityMessage
} from "./auth.js";

/* ============================================================================
   CẤU HÌNH LIÊN HỆ & THÔNG BÁO CẬP NHẬT — SỬA TRỰC TIẾP TẠI ĐÂY
   ============================================================================ */
// Link mời nhóm Zalo học tập
const SUPPORT_ZALO_URL = "https://zalo.me/g/urwafj4d8peux16uilpt";
// Email nhận thư hỗ trợ & góp ý dự phòng
const SUPPORT_EMAIL = "gianghai2k6@gmail.com";
// Tiêu đề thư mặc định khi bấm nút Email / Gửi thư hỗ trợ
const SUPPORT_MAIL_SUBJECT = "[PHI1001] Ho tro hoc tap";
// Danh sách thông báo cập nhật (mới nhất ở đầu). Thêm mục mới = thêm 1 object với id KHÔNG trùng.
const APP_NOTIFICATIONS = [
  {
    id: "2026-12-22-dark-mode-bgm",
    date: "2026-12-22",
    title: "Giao diện Dark Mode & Nhạc nền học tập",
    content: "Mục 7. Cài đặt: tự chuyển Sáng/Tối theo giờ (tối từ 18:00), nhạc nền Lo-fi / Mưa nhẹ và tiếng bấm Web Audio. Trang PDF Slide & Giáo trình giữ nguyên màu gốc.",
    tag: "Giao diện"
  },
  {
    id: "2026-12-18-cuphi-companion",
    date: "2026-12-18",
    title: "Cú Phi nâng cấp: mục 6. Bạn Đồng Hành",
    content: "Hỏi Cú Phi toàn màn hình, trò chuyện theo từng chuyên đề, ôn câu hay sai và nhận xét bài thi thử ngay trong không gian riêng.",
    tag: "Cú Phi"
  },
  {
    id: "2026-12-11-diagnostic-45",
    date: "2026-12-11",
    title: "Test chẩn đoán đầu vào 45 câu – 45 phút",
    content: "Làm bài chẩn đoán có bấm giờ để hệ thống mở đúng chương phù hợp với trình độ của bạn; kết quả hiển thị biểu đồ Đúng – Sai – Bỏ qua kèm nhận xét từ Cú Phi.",
    tag: "Luyện tập"
  },
  {
    id: "2026-12-10-result-screen",
    date: "2026-12-10",
    title: "Màn hình kết quả mới cho bài thi thử",
    content: "Biểu đồ vòng tròn Đúng – Sai – Bỏ qua cùng linh vật Cú Phi động viên sau mỗi bài thi thử và bài test chẩn đoán.",
    tag: "Tính năng"
  }
];
const NOTIFICATIONS_READ_STORAGE_KEY = "triethoc_read_notifs";

// Cấu hình Worker cho Mozilla PDF.js v3.11.174
if (typeof window !== "undefined" && window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const DEFAULT_SLIDE_PDF_PATH = "./assets/slides/slide-triet-hoc.pdf";
const DEFAULT_BOOK_PDF_PATH = "./assets/books/giao-trinh-triet-hoc.pdf";
const DEFAULT_TOTAL_SLIDE_PAGES = 388;
const DEFAULT_TOTAL_BOOK_PAGES = 231;
const DEFAULT_AVATAR_SVG =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 24 24' fill='%231E3A8A'><circle cx='12' cy='8' r='4' fill='%23FCD34D'/><path d='M4 20c0-4 4-6 8-6s8 2 8 6' fill='%23FFFFFF'/></svg>";

const CURRICULUM_CHAPTERS_META = [
  {
    chapterId: "chuong_1",
    chapterNumber: "Chương 01",
    tagLabel: "Chương 01 • Nhập môn",
    pagesRange: "Slide 6 – 54",
    title: "Triết học và vai trò của triết học trong đời sống xã hội"
  },
  {
    chapterId: "chuong_2",
    chapterNumber: "Chương 02",
    tagLabel: "Chương 02 • Trọng tâm",
    pagesRange: "Slide 55 – 210",
    title: "Chủ nghĩa duy vật biện chứng"
  },
  {
    chapterId: "chuong_3",
    chapterNumber: "Chương 03",
    tagLabel: "Chương 03 • Vận dụng",
    pagesRange: "Slide 211 – 388",
    title: "Chủ nghĩa duy vật lịch sử"
  }
];

let LESSONS_DATA = {};
let ALL_QUIZ_QUESTIONS = [];
let ESSAY_PROMPTS_DATA = [];
let ALL_ESSAY_QUESTIONS = [];
let ALL_FLASHCARDS = [];

/* Chỉ mục tìm kiếm tiền xử lý 1 lần khi nạp data.json */
let SEARCH_INDEX = {
  lessons: [],
  questions: [],
  essays: [],
  flashcards: []
};

/* Trạng thái Tab 2 Phòng luyện tập: Ngân hàng 66 câu Tự luận */
let essayChapterFilter = "all"; // "all" | "ch1" | "ch2" | "ch3"
let essaySearchQuery = "";
let essayFilteredList = [];
let activeEssayQuestionId = "tl-1";
let isSampleAnswerVisible = false;
let essayDraftsByQuestion = {};
let essayResultsByQuestion = {};

/* Trạng thái Tính năng 1: Thẻ ghi nhớ (Flashcards 3D) */
let activePracticeModeId = "practice-pane-single";
let fcChapterFilter = "all";
let fcStatusFilter = "all";
let fcFilteredList = [];
let fcCurrentIndex = 0;
let fcIsFlipped = false;
let fcMemoryMap = {}; // { [cardId]: "mastered" | "review" }

/* Trạng thái Tính năng 2: Thi thử tổng hợp (Mock Exam 45 phút) */
let mockExamSelectedSize = 30;
let mockExamQuestions = [];
let mockExamAnswers = {};
let mockExamFlags = {};
let mockExamDurationSec = 45 * 60;
let mockExamRemainingSec = 45 * 60;
let mockExamTimerInterval = null;
let mockExamIsRunning = false;
let mockExamStartTimeMs = 0;
let mockExamEndTimeMs = 0;
let mockExamActiveIdx = 0;
let mockReviewFilter = "all"; // "all" | "wrong"
let mockLastGradedSummary = null;

/* Trạng thái Trợ giảng AI nội bộ, Chuyên ngành, Vấn đáp Socratic & Luyện tập thích ứng */
const FREE_CHAT_CONTEXT_ID = "__free__";
const aiTutorState = {
  isOpen: false,
  isFullscreen: false,
  isSending: false,
  activeContextId: "",
  historiesByLesson: {},
  loadedRemoteLessons: {}
};

/* Trạng thái Tab Cộng đồng (Chat học tập realtime gộp chung cửa sổ Cú Phi) */
const COMMUNITY_MAX_CHARS = 400;
const COMMUNITY_SEND_COOLDOWN_MS = 3000;
const COMMUNITY_AVATAR_PALETTE = [
  "#2563EB",
  "#0D9488",
  "#7C3AED",
  "#DB2777",
  "#D97706",
  "#059669",
  "#4F46E5",
  "#DC2626",
  "#0284C7",
  "#9333EA"
];

const communityChatState = {
  activeTab: "cuphi", // "cuphi" | "community"
  unsubscribe: null,
  isListening: false,
  hasInitialSnapshot: false,
  forceScrollOnNextSnapshot: false,
  messages: [],
  errorText: "",
  replyTo: null, // { id, authorName, text } | null
  draftText: "",
  isSending: false,
  deletingMessageIds: {},
  cooldownUntilMs: 0,
  cooldownIntervalId: null
};
let aiPinPayloads = [];
let aiMistakeExplanationsCache = {};
let activeStudentMajor = "Chung (Tất cả ngành)";
let essayMissingKeywordsHistory = [];
let aiGeneratedFlashcards = [];

const adaptiveQuizDrillState = {
  isVisible: false,
  isGenerating: false,
  questions: [],
  selectedAnswers: {},
  checkedResults: {},
  metaText: ""
};

const socraticVivaState = {
  isOpen: false,
  isSending: false,
  lessonId: "",
  turnNumber: 1,
  isFinished: false,
  history: [],
  transcript: [],
  finalResult: null
};

let searchKeyboardActiveIdx = -1;
let fcTouchStartX = 0;
let fcTouchStartY = 0;
let overviewRoadmapAnimRafId = null;

/* Trạng thái Tính năng 3: Ngân hàng Câu hay làm sai (Mistake Review) */
let mistakeQuestionIds = new Set();

/* Trạng thái Tính năng 4: Ghi nhớ trang đọc dở (Resume Reading) & Ghi chú cá nhân */
let lastReadingState = null;
let lastReadingSaveTimer = null;
let isInitialLessonBootstrap = true;
let notesCacheByLesson = {};
let lastSavedNotesByLesson = {};
let noteInputDirtyByLesson = {};

/* Trạng thái Sổ tay ghi chú tổng hợp 10 chuyên đề */
const masterNotebookState = {
  searchQuery: "",
  filterMode: "all", // "all" | "filled"
  isSyncingRemote: false,
  updatedAtByLesson: {}
};

/* Trạng thái Tính năng 6: Chuỗi ngày tự học (Study Streak) & Mục tiêu mỗi ngày */
let studyStreakState = {
  currentStreak: 0,
  lastStudyDate: "",
  todayDate: "",
  todayActions: 0,
  todayLessonsDone: 0,
  todayQuizCount: 0
};

/* Trạng thái Biểu đồ chuỗi hoạt động theo tháng (GitHub Contribution Style) */
const DAILY_ACTIVITY_STORAGE_KEY = "triethoc_daily_activity";
const DAILY_ACTIVITY_UID_KEY = "triethoc_daily_activity_uid";
let dailyActivityMap = {}; // { "YYYY-MM-DD": count }
let activityViewYear = new Date().getFullYear();
let activityViewMonth = new Date().getMonth(); // 0..11
let activitySelectedDateKey = "";

let activeStudentUser = null;
let studentProgressMap = {};
let completedLessons = new Set();

/* Trạng thái Onboarding Placement kiểu Chess.com & Lộ trình Khóa mềm 3 Chương */
const PROGRESSION_STORAGE_KEY = "triethoc_progression_state";
const PROGRESSION_SCOPED_PREFIX = "triethoc_progression_state_";
const DIAGNOSTIC_DRAFT_STORAGE_KEY = "triethoc_diagnostic_draft";
const DIAGNOSTIC_DURATION_SEC = 45 * 60;

let progressionState = {
  initialized: false,
  startingLevel: "ch1",
  unlockedMaxChapter: 1,
  bypassedChapters: [],
  updatedAt: "",
  diagnosticResult: null
};

let placementModalState = {
  isOpen: false,
  isFirstTime: false,
  mode: "quick", // "quick" | "diagnostic"
  questions: [],
  answers: {},
  flags: {},
  isRunning: false,
  submitted: false,
  startTimeMs: 0,
  endTimeMs: 0,
  remainingSec: DIAGNOSTIC_DURATION_SEC,
  timerInterval: null,
  activeIdx: 0,
  reviewFilter: "all", // "all" | "wrong" | "correct"
  result: null,
  aiReport: null,
  isAiLoading: false
};

let softLockModalContext = {
  isOpen: false,
  targetChapterId: "",
  targetLessonId: "",
  onBypassAction: null
};

let celebrationAutoHideTimer = null;
let celebrationTargetLessonId = "";

let currentActiveViewId = "view-overview";
let currentLessonId = "";
let currentQuizChapterFilter = "all";

/* Bộ nhớ đệm PDF đa nguồn độc lập (Slide bài giảng & Giáo trình chuẩn Bộ GD&ĐT) */
const pdfCache = {
  slide: {
    doc: null,
    promise: null,
    url: DEFAULT_SLIDE_PDF_PATH,
    totalPages: DEFAULT_TOTAL_SLIDE_PAGES,
    currentPage: 6,
    zoom: 1.0,
    fallback: false
  },
  book: {
    doc: null,
    promise: null,
    url: DEFAULT_BOOK_PDF_PATH,
    totalPages: DEFAULT_TOTAL_BOOK_PAGES,
    currentPage: 8,
    zoom: 1.0,
    fallback: false
  }
};

let activeMaterialTabMode = "summary"; // "summary" | "slide" | "book"
let activePdfSource = "slide";         // "slide" | "book"
let isPageRendering = false;
let pendingRenderRequest = null;
let activeRenderTask = null;
let pdfRenderGeneration = 0;

const quizAppState = {
  questions: [],
  selectedAnswers: {},
  checkedResults: {},
  countedAttemptChapters: {}
};

/* ============================================================================
   MỤC 7. CÀI ĐẶT: HỆ THỐNG GIAO DIỆN (THEO GIỜ / SÁNG / TỐI), WEB AUDIO API & CÔNG TẮC LUYỆN TẬP
   Lưu trữ bền vững trong localStorage ("triethoc_user_settings")
   ============================================================================ */
const USER_SETTINGS_STORAGE_KEY = "triethoc_user_settings";
const AMBIENT_PRESET_LABELS = {
  lofi_pad: "Hợp âm đệm Lo-fi ấm",
  rain: "Mưa nhẹ trên kính",
  zen_rain: "Chuông gió & Mưa thoáng",
  off: "Tắt nhạc"
};
const DEFAULT_AMBIENT_PRESET = "lofi_pad";

function normalizeAmbientPreset(rawPreset) {
  return (rawPreset === "lofi_pad" || rawPreset === "rain" || rawPreset === "zen_rain")
    ? rawPreset
    : DEFAULT_AMBIENT_PRESET;
}

const DEFAULT_USER_SETTINGS = {
  themeMode: "auto",              // "auto" | "light" | "dark"
  sfxEnabled: true,               // Tiếng bấm & hiệu ứng đúng/sai (SFX)
  bgmEnabled: false,              // Nhạc nền học tập
  ambientPreset: DEFAULT_AMBIENT_PRESET, // "lofi_pad" | "rain" | "zen_rain"
  bgmVolume: 45,                  // 0..100 (%)
  showFloatingMascot: true,       // Hiện linh vật nổi Cú Phi (góc dưới phải) ở mục 1–5
  instantQuizCheck: false         // Chấm ngay khi chọn đáp án (Tab 1 Trắc nghiệm)
};

let userSettings = Object.assign({}, DEFAULT_USER_SETTINGS);
let autoThemeClockTimer = null;

function sanitizeUserSettings(raw) {
  const src = (raw && typeof raw === "object") ? raw : {};
  const mode = (src.themeMode === "light" || src.themeMode === "dark" || src.themeMode === "auto")
    ? src.themeMode
    : DEFAULT_USER_SETTINGS.themeMode;
  const volNum = Number(src.bgmVolume);
  const clampedVol = Number.isFinite(volNum)
    ? Math.max(0, Math.min(100, Math.round(volNum)))
    : DEFAULT_USER_SETTINGS.bgmVolume;
  const rawPreset = src.ambientPreset;
  const bgmEnabled = rawPreset === "off"
    ? false
    : (typeof src.bgmEnabled === "boolean" ? src.bgmEnabled : DEFAULT_USER_SETTINGS.bgmEnabled);

  return {
    themeMode: mode,
    sfxEnabled: typeof src.sfxEnabled === "boolean" ? src.sfxEnabled : DEFAULT_USER_SETTINGS.sfxEnabled,
    bgmEnabled: bgmEnabled,
    ambientPreset: normalizeAmbientPreset(rawPreset),
    bgmVolume: clampedVol,
    showFloatingMascot: typeof src.showFloatingMascot === "boolean"
      ? src.showFloatingMascot
      : DEFAULT_USER_SETTINGS.showFloatingMascot,
    instantQuizCheck: typeof src.instantQuizCheck === "boolean"
      ? src.instantQuizCheck
      : DEFAULT_USER_SETTINGS.instantQuizCheck
  };
}

function loadUserSettingsFromStorage() {
  try {
    const raw = localStorage.getItem(USER_SETTINGS_STORAGE_KEY);
    if (raw) {
      userSettings = sanitizeUserSettings(JSON.parse(raw));
      return userSettings;
    }
  } catch (err) {
    console.warn("[User Settings] Không thể đọc cài đặt từ localStorage:", err);
  }
  userSettings = Object.assign({}, DEFAULT_USER_SETTINGS);
  return userSettings;
}

function saveUserSettingsToStorage() {
  userSettings = sanitizeUserSettings(userSettings);
  try {
    localStorage.setItem(USER_SETTINGS_STORAGE_KEY, JSON.stringify(userSettings));
  } catch (err) {
    console.warn("[User Settings] Không thể lưu cài đặt vào localStorage:", err);
  }
}

function resolveEffectiveTheme(mode) {
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  const hr = new Date().getHours();
  return (hr >= 18 || hr < 6) ? "dark" : "light";
}

function applyThemeFromSettings() {
  const effectiveTheme = resolveEffectiveTheme(userSettings.themeMode);
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute("data-theme", effectiveTheme);
    document.documentElement.setAttribute("data-theme-mode", userSettings.themeMode);
    document.documentElement.style.colorScheme = effectiveTheme;
  }

  if (typeof document !== "undefined") {
    document.querySelectorAll(".settings-theme-opt[data-theme-mode]").forEach(function (btn) {
      const btnMode = btn.getAttribute("data-theme-mode");
      const isSelected = btnMode === userSettings.themeMode;
      btn.classList.toggle("is-active", isSelected);
      btn.setAttribute("aria-checked", isSelected ? "true" : "false");
    });
  }
  return effectiveTheme;
}

function startAutoThemeClockWatcher() {
  if (autoThemeClockTimer !== null) {
    clearInterval(autoThemeClockTimer);
  }
  autoThemeClockTimer = setInterval(function () {
    if (userSettings.themeMode === "auto") {
      applyThemeFromSettings();
    }
  }, 30000);
}

// Áp dụng cài đặt giao diện ngay khi nạp module
loadUserSettingsFromStorage();
applyThemeFromSettings();

/* Bộ tổng hợp âm thanh SFX & Nhạc nền học tập thuần Web Audio API (3 chế độ: Lo-fi / Mưa / Chuông gió) */
// Dự phòng phát vòng lặp file .mp3 qua new Audio() nếu sau này bổ sung vào thư mục assets/audio/:
const EXTERNAL_TRACKS = {
  // lofi_pad: "./assets/audio/lofi-pad.mp3",
  // rain: "./assets/audio/rain-glass.mp3",
  // zen_rain: "./assets/audio/zen-rain.mp3"
};

const studyAudioEngine = {
  ctx: null,
  isPlayingBgm: false,
  activePreset: "off",
  sessionId: 0,
  hasUserGesture: false,
  lastClickSfxMs: 0,
  pinkNoiseBuffer: null,
  bgmMasterGain: null,
  bgmActiveNodes: [],
  bgmTimers: [],
  externalAudio: null,
  externalFadeTimer: null
};

// Tiến trình 4 hợp âm Lo-fi ấm: Cmaj7 -> Am9 -> Fmaj7 -> G6 (nền trung âm > 160 Hz, tránh ù)
const LOFI_STUDY_CHORDS = [
  [261.63, 329.63, 392.00, 493.88],         // Cmaj7 (C4 - E4 - G4 - B4)
  [220.00, 261.63, 329.63, 392.00, 493.88], // Am9   (A3 - C4 - E4 - G4 - B4)
  [174.61, 220.00, 261.63, 329.63],         // Fmaj7 (F3 - A3 - C4 - E4)
  [196.00, 246.94, 293.66, 329.63]          // G6    (G3 - B3 - D4 - E4)
];

// Âm giai ngũ cung C5–A5 cho chuông gió Zen
const ZEN_PENTATONIC_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00];

function ensureStudyAudioContextFromGesture() {
  if (typeof window === "undefined") return null;
  const AudioCtxCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtxCtor) return null;

  studyAudioEngine.hasUserGesture = true;
  if (!studyAudioEngine.ctx) {
    try {
      studyAudioEngine.ctx = new AudioCtxCtor();
    } catch (err) {
      console.warn("[Web Audio] Không thể khởi tạo AudioContext:", err);
      return null;
    }
  }
  if (studyAudioEngine.ctx && studyAudioEngine.ctx.state === "suspended") {
    studyAudioEngine.ctx.resume().catch(function () {});
  }
  return studyAudioEngine.ctx;
}

function getTargetBgmLinearGain(volumePct) {
  const pct = Math.max(0, Math.min(100, Number(volumePct) || 0)) / 100;
  return Number((Math.pow(pct, 1.35) * 0.34).toFixed(5));
}

function getExternalTrackVolume(volumePct) {
  const pct = Math.max(0, Math.min(100, Number(volumePct) || 0)) / 100;
  return Math.max(0, Math.min(1, Number((Math.pow(pct, 1.35) * 0.65).toFixed(4))));
}

function registerBgmTimer(timerId) {
  studyAudioEngine.bgmTimers.push(timerId);
  return timerId;
}

function clearAllBgmTimers() {
  while (studyAudioEngine.bgmTimers.length > 0) {
    clearTimeout(studyAudioEngine.bgmTimers.pop());
  }
}

function buildSeamlessPinkNoiseBuffer(ctx) {
  if (studyAudioEngine.pinkNoiseBuffer && studyAudioEngine.pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
    return studyAudioEngine.pinkNoiseBuffer;
  }
  const durationSec = 6;
  const sampleRate = ctx.sampleRate;
  const totalFrames = sampleRate * durationSec;
  const fadeFrames = Math.floor(sampleRate * 0.4);
  const buffer = ctx.createBuffer(2, totalFrames, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const raw = new Float32Array(totalFrames + fadeFrames);
    // Công thức Pink Noise của Paul Kellet (-3 dB/quãng tám, tự nhiên và thoáng, không ù trầm)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = pink * 0.11;
    }
    for (let i = 0; i < totalFrames; i++) {
      if (i < fadeFrames) {
        const alpha = i / fadeFrames;
        const tailMix = raw[totalFrames + i];
        data[i] = raw[i] * alpha + tailMix * (1 - alpha);
      } else {
        data[i] = raw[i];
      }
      if (data[i] > 0.95) data[i] = 0.95;
      if (data[i] < -0.95) data[i] = -0.95;
    }
  }

  studyAudioEngine.pinkNoiseBuffer = buffer;
  return buffer;
}

function stopExternalAudioTrack(immediate) {
  if (studyAudioEngine.externalFadeTimer !== null) {
    clearInterval(studyAudioEngine.externalFadeTimer);
    studyAudioEngine.externalFadeTimer = null;
  }
  const audioEl = studyAudioEngine.externalAudio;
  studyAudioEngine.externalAudio = null;
  if (!audioEl) return;

  if (immediate || audioEl.paused || audioEl.volume <= 0.01) {
    try { audioEl.pause(); } catch (e) {}
    try { audioEl.currentTime = 0; } catch (e) {}
    return;
  }

  const startVol = audioEl.volume;
  const stepMs = 25;
  const totalSteps = 8;
  let step = 0;
  const fadeTimer = setInterval(function () {
    step += 1;
    const ratio = Math.max(0, 1 - step / totalSteps);
    try { audioEl.volume = startVol * ratio; } catch (e) {}
    if (step >= totalSteps) {
      clearInterval(fadeTimer);
      try { audioEl.pause(); } catch (e) {}
      try { audioEl.currentTime = 0; } catch (e) {}
    }
  }, stepMs);
  studyAudioEngine.externalFadeTimer = fadeTimer;
}

function stopStudyBgm(immediate) {
  studyAudioEngine.sessionId += 1;
  clearAllBgmTimers();
  stopExternalAudioTrack(immediate);

  const ctx = studyAudioEngine.ctx;
  const master = studyAudioEngine.bgmMasterGain;
  const nodesToCleanup = studyAudioEngine.bgmActiveNodes.slice();
  studyAudioEngine.bgmActiveNodes = [];
  studyAudioEngine.bgmMasterGain = null;
  studyAudioEngine.isPlayingBgm = false;
  studyAudioEngine.activePreset = "off";

  const cleanupNodes = function () {
    nodesToCleanup.forEach(function (node) {
      if (!node) return;
      if (typeof node.stop === "function") {
        try { node.stop(); } catch (e) {}
      }
      if (typeof node.disconnect === "function") {
        try { node.disconnect(); } catch (e) {}
      }
    });
    if (master && typeof master.disconnect === "function") {
      try { master.disconnect(); } catch (e) {}
    }
  };

  if (ctx && master && !immediate && ctx.state === "running") {
    try {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.05);
      setTimeout(cleanupNodes, 260);
    } catch (e) {
      cleanupNodes();
    }
  } else {
    cleanupNodes();
  }

  syncAudioControlsUI();
}

function trackTransientBgmNode(node, trackedNodes) {
  trackedNodes.push(node);
  return node;
}

function releaseTrackedNode(node, trackedNodes) {
  const idx = trackedNodes.indexOf(node);
  if (idx !== -1) trackedNodes.splice(idx, 1);
  if (node && typeof node.disconnect === "function") {
    try { node.disconnect(); } catch (e) {}
  }
}

function createRainNoiseLayer(ctx, masterGain, now, levelScale, trackedNodes) {
  const pinkBuffer = buildSeamlessPinkNoiseBuffer(ctx);
  const rainSource = ctx.createBufferSource();
  rainSource.buffer = pinkBuffer;
  rainSource.loop = true;

  const rainHighpass = ctx.createBiquadFilter();
  rainHighpass.type = "highpass";
  rainHighpass.frequency.setValueAtTime(550, now);
  rainHighpass.Q.setValueAtTime(0.6, now);

  const rainLowpass = ctx.createBiquadFilter();
  rainLowpass.type = "lowpass";
  rainLowpass.frequency.setValueAtTime(2400, now);
  rainLowpass.Q.setValueAtTime(0.7, now);

  const rainLfo = ctx.createOscillator();
  rainLfo.type = "sine";
  rainLfo.frequency.setValueAtTime(0.14, now);
  const rainLfoDepth = ctx.createGain();
  rainLfoDepth.gain.setValueAtTime(380, now);
  rainLfo.connect(rainLfoDepth);
  rainLfoDepth.connect(rainLowpass.frequency);

  const rainGain = ctx.createGain();
  rainGain.gain.setValueAtTime(0.72 * levelScale, now);

  rainSource.connect(rainHighpass);
  rainHighpass.connect(rainLowpass);
  rainLowpass.connect(rainGain);
  rainGain.connect(masterGain);

  rainSource.start(now);
  rainLfo.start(now);
  trackedNodes.push(rainSource, rainLfo, rainLfoDepth, rainHighpass, rainLowpass, rainGain);
}

function startLofiPadLayer(ctx, masterGain, now, sessionId, trackedNodes) {
  const padHighpass = ctx.createBiquadFilter();
  padHighpass.type = "highpass";
  padHighpass.frequency.setValueAtTime(160, now);
  padHighpass.Q.setValueAtTime(0.7, now);

  const padLowpass = ctx.createBiquadFilter();
  padLowpass.type = "lowpass";
  padLowpass.frequency.setValueAtTime(1050, now);
  padLowpass.Q.setValueAtTime(0.65, now);

  const padBusGain = ctx.createGain();
  padBusGain.gain.setValueAtTime(0.68, now);

  padHighpass.connect(padLowpass);
  padLowpass.connect(padBusGain);
  padBusGain.connect(masterGain);
  trackedNodes.push(padHighpass, padLowpass, padBusGain);

  let chordIdx = 0;

  function triggerChordStep() {
    if (sessionId !== studyAudioEngine.sessionId || !studyAudioEngine.ctx || !studyAudioEngine.isPlayingBgm) {
      return;
    }
    const currentCtx = studyAudioEngine.ctx;
    const chord = LOFI_STUDY_CHORDS[chordIdx];
    chordIdx = (chordIdx + 1) % LOFI_STUDY_CHORDS.length;
    const t = currentCtx.currentTime;

    chord.forEach(function (freq, voiceIdx) {
      const noteStart = t + voiceIdx * 0.16;
      const osc = trackTransientBgmNode(currentCtx.createOscillator(), trackedNodes);
      const voiceGain = trackTransientBgmNode(currentCtx.createGain(), trackedNodes);

      osc.type = voiceIdx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, noteStart);
      osc.detune.setValueAtTime((voiceIdx - 1.5) * 4, noteStart);

      const peakGain = voiceIdx === 0 ? 0.2 : 0.15;
      voiceGain.gain.setValueAtTime(0.0001, noteStart);
      voiceGain.gain.linearRampToValueAtTime(peakGain, noteStart + 0.24);
      voiceGain.gain.setTargetAtTime(0.0001, noteStart + 0.9, 1.25);

      osc.connect(voiceGain);
      voiceGain.connect(padHighpass);
      osc.start(noteStart);
      osc.stop(noteStart + 4.85);
      osc.onended = function () {
        releaseTrackedNode(osc, trackedNodes);
        releaseTrackedNode(voiceGain, trackedNodes);
      };
    });

    registerBgmTimer(setTimeout(triggerChordStep, 4800));
  }

  triggerChordStep();
}

function startZenChimesLayer(ctx, masterGain, now, sessionId, trackedNodes) {
  const chimeBusGain = ctx.createGain();
  chimeBusGain.gain.setValueAtTime(0.52, now);
  chimeBusGain.connect(masterGain);
  trackedNodes.push(chimeBusGain);

  let lastNoteIdx = -1;

  function triggerChime() {
    if (sessionId !== studyAudioEngine.sessionId || !studyAudioEngine.ctx || !studyAudioEngine.isPlayingBgm) {
      return;
    }
    const currentCtx = studyAudioEngine.ctx;
    const t = currentCtx.currentTime;

    let noteIdx = Math.floor(Math.random() * ZEN_PENTATONIC_NOTES.length);
    if (noteIdx === lastNoteIdx) {
      noteIdx = (noteIdx + 1 + Math.floor(Math.random() * 2)) % ZEN_PENTATONIC_NOTES.length;
    }
    lastNoteIdx = noteIdx;
    const freq = ZEN_PENTATONIC_NOTES[noteIdx];

    const fundamentalOsc = trackTransientBgmNode(currentCtx.createOscillator(), trackedNodes);
    const fundamentalGain = trackTransientBgmNode(currentCtx.createGain(), trackedNodes);
    fundamentalOsc.type = "sine";
    fundamentalOsc.frequency.setValueAtTime(freq, t);

    fundamentalGain.gain.setValueAtTime(0.0001, t);
    fundamentalGain.gain.linearRampToValueAtTime(0.24, t + 0.018);
    fundamentalGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.55);

    fundamentalOsc.connect(fundamentalGain);
    fundamentalGain.connect(chimeBusGain);
    fundamentalOsc.start(t);
    fundamentalOsc.stop(t + 2.65);
    fundamentalOsc.onended = function () {
      releaseTrackedNode(fundamentalOsc, trackedNodes);
      releaseTrackedNode(fundamentalGain, trackedNodes);
    };

    const overtoneOsc = trackTransientBgmNode(currentCtx.createOscillator(), trackedNodes);
    const overtoneGain = trackTransientBgmNode(currentCtx.createGain(), trackedNodes);
    overtoneOsc.type = "sine";
    overtoneOsc.frequency.setValueAtTime(freq * 2, t);

    overtoneGain.gain.setValueAtTime(0.0001, t);
    overtoneGain.gain.linearRampToValueAtTime(0.032, t + 0.012);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

    overtoneOsc.connect(overtoneGain);
    overtoneGain.connect(chimeBusGain);
    overtoneOsc.start(t);
    overtoneOsc.stop(t + 1.45);
    overtoneOsc.onended = function () {
      releaseTrackedNode(overtoneOsc, trackedNodes);
      releaseTrackedNode(overtoneGain, trackedNodes);
    };

    const nextDelayMs = 2500 + Math.random() * 2200;
    registerBgmTimer(setTimeout(triggerChime, nextDelayMs));
  }

  registerBgmTimer(setTimeout(triggerChime, 450));
}

function startStudyBgmFromGesture(forceRestart) {
  const preset = userSettings.bgmEnabled ? normalizeAmbientPreset(userSettings.ambientPreset) : "off";
  if (preset === "off") {
    stopStudyBgm(false);
    return false;
  }

  const externalUrl = EXTERNAL_TRACKS && typeof EXTERNAL_TRACKS[preset] === "string"
    ? EXTERNAL_TRACKS[preset].trim()
    : "";

  if (
    !forceRestart &&
    studyAudioEngine.isPlayingBgm &&
    studyAudioEngine.activePreset === preset
  ) {
    if (studyAudioEngine.externalAudio) {
      studyAudioEngine.externalAudio.volume = getExternalTrackVolume(userSettings.bgmVolume);
    } else if (studyAudioEngine.ctx && studyAudioEngine.bgmMasterGain) {
      const targetGain = getTargetBgmLinearGain(userSettings.bgmVolume);
      studyAudioEngine.bgmMasterGain.gain.setTargetAtTime(targetGain, studyAudioEngine.ctx.currentTime, 0.08);
    }
    syncAudioControlsUI();
    return true;
  }

  if (externalUrl) {
    stopStudyBgm(false);
    const sessionId = studyAudioEngine.sessionId + 1;
    studyAudioEngine.sessionId = sessionId;
    const audioEl = new Audio(externalUrl);
    audioEl.loop = true;
    audioEl.volume = getExternalTrackVolume(userSettings.bgmVolume);
    studyAudioEngine.externalAudio = audioEl;
    studyAudioEngine.isPlayingBgm = true;
    studyAudioEngine.activePreset = preset;
    audioEl.play().catch(function () {
      if (sessionId === studyAudioEngine.sessionId) {
        stopStudyBgm(true);
      }
    });
    syncAudioControlsUI();
    return true;
  }

  const ctx = ensureStudyAudioContextFromGesture();
  if (!ctx) return false;

  // Hạ volume nguồn cũ mượt (setTargetAtTime) + dọn timer trước khi tạo preset mới
  stopStudyBgm(false);

  const sessionId = studyAudioEngine.sessionId + 1;
  studyAudioEngine.sessionId = sessionId;

  const now = ctx.currentTime;
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.connect(ctx.destination);

  const targetGain = getTargetBgmLinearGain(userSettings.bgmVolume);
  masterGain.gain.setTargetAtTime(targetGain, now + 0.02, 0.28);

  const trackedNodes = [];
  studyAudioEngine.bgmMasterGain = masterGain;
  studyAudioEngine.bgmActiveNodes = trackedNodes;
  studyAudioEngine.isPlayingBgm = true;
  studyAudioEngine.activePreset = preset;

  if (preset === "lofi_pad") {
    startLofiPadLayer(ctx, masterGain, now, sessionId, trackedNodes);
  } else if (preset === "rain") {
    createRainNoiseLayer(ctx, masterGain, now, 1, trackedNodes);
  } else if (preset === "zen_rain") {
    createRainNoiseLayer(ctx, masterGain, now, 0.35, trackedNodes);
    startZenChimesLayer(ctx, masterGain, now, sessionId, trackedNodes);
  }

  syncAudioControlsUI();
  return true;
}

function updateStudyBgmVolume(nextVolumePct) {
  userSettings.bgmVolume = Math.max(0, Math.min(100, Math.round(Number(nextVolumePct) || 0)));
  saveUserSettingsToStorage();
  if (studyAudioEngine.isPlayingBgm) {
    if (studyAudioEngine.externalAudio) {
      studyAudioEngine.externalAudio.volume = getExternalTrackVolume(userSettings.bgmVolume);
    } else if (studyAudioEngine.ctx && studyAudioEngine.bgmMasterGain) {
      const targetGain = getTargetBgmLinearGain(userSettings.bgmVolume);
      studyAudioEngine.bgmMasterGain.gain.setTargetAtTime(
        targetGain,
        studyAudioEngine.ctx.currentTime,
        0.06
      );
    }
  }
  syncAudioControlsUI();
}

function playStudySfx(type) {
  if (!userSettings.sfxEnabled) return;
  const ctx = ensureStudyAudioContextFromGesture();
  if (!ctx) return;

  const nowMs = Date.now();
  if (type === "click") {
    if (nowMs - studyAudioEngine.lastClickSfxMs < 40) return;
    studyAudioEngine.lastClickSfxMs = nowMs;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.028);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.04, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.034);
    return;
  }

  if (type === "correct") {
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5 - E5 - G5 - C6 sáng dịu
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2800, t);
    filter.connect(ctx.destination);

    notes.forEach(function (freq, idx) {
      const startAt = t + idx * 0.052;
      const dur = idx === notes.length - 1 ? 0.34 : 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, startAt);

      const peak = idx === notes.length - 1 ? 0.055 : 0.072;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(peak, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.02);
    });
    return;
  }

  if (type === "wrong") {
    const t = ctx.currentTime;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = "lowpass";
    lowFilter.frequency.setValueAtTime(540, t);
    lowFilter.connect(ctx.destination);

    const tones = [
      { freq: 174.61, offset: 0, dur: 0.12 },
      { freq: 138.59, offset: 0.095, dur: 0.20 }
    ];
    tones.forEach(function (note) {
      const startAt = t + note.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(note.freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(0.08, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.dur);

      osc.connect(gain);
      gain.connect(lowFilter);
      osc.start(startAt);
      osc.stop(startAt + note.dur + 0.02);
    });
  }
}

function syncAudioControlsUI() {
  if (typeof document === "undefined") return;

  const activePreset = normalizeAmbientPreset(userSettings.ambientPreset);
  const presetLabel = AMBIENT_PRESET_LABELS[activePreset] || AMBIENT_PRESET_LABELS[DEFAULT_AMBIENT_PRESET];

  const topbarBtn = document.getElementById("topbar-bgm-toggle-btn");
  if (topbarBtn) {
    const isOn = Boolean(userSettings.bgmEnabled);
    const isPlaying = Boolean(isOn && studyAudioEngine.isPlayingBgm);
    topbarBtn.classList.toggle("is-active", isOn);
    topbarBtn.classList.toggle("is-playing", isPlaying);
    topbarBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
    topbarBtn.title = isOn
      ? (isPlaying
          ? ("Đang phát: " + presetLabel + " (" + userSettings.bgmVolume + "%) — Bấm để tắt")
          : ("Nhạc nền đang bật (" + presetLabel + ", tự phát sau thao tác click đầu tiên) — Bấm để tắt"))
      : ("Nhạc nền học tập (" + presetLabel + "): Đang tắt — Bấm để bật");
  }

  const sfxToggle = document.getElementById("setting-sfx-toggle");
  if (sfxToggle) sfxToggle.checked = Boolean(userSettings.sfxEnabled);

  const bgmToggle = document.getElementById("setting-bgm-toggle");
  if (bgmToggle) bgmToggle.checked = Boolean(userSettings.bgmEnabled);

  const presetSelect = document.getElementById("setting-bgm-preset");
  if (presetSelect && presetSelect.value !== activePreset) {
    presetSelect.value = activePreset;
  }

  const volSlider = document.getElementById("setting-bgm-volume");
  if (volSlider && Number(volSlider.value) !== userSettings.bgmVolume) {
    volSlider.value = String(userSettings.bgmVolume);
  }

  const volLabel = document.getElementById("setting-bgm-volume-value");
  if (volLabel) {
    volLabel.textContent = userSettings.bgmVolume + "%";
  }
}

function syncFloatingMascotVisibility() {
  if (typeof document === "undefined") return;
  const aiChatContainer = document.getElementById("ai-chat-container");
  const isCompanionView = currentActiveViewId === "view-companion";
  const hideBySetting = !Boolean(userSettings.showFloatingMascot);

  if (aiChatContainer) {
    aiChatContainer.classList.toggle("is-hidden-for-companion", isCompanionView);
    aiChatContainer.classList.toggle("is-hidden-by-setting", hideBySetting);
  }

  if (hideBySetting && (aiTutorState.isOpen || aiTutorState.isFullscreen)) {
    setAiTutorPanelOpen(false);
  }

  const mascotToggle = document.getElementById("setting-mascot-toggle");
  if (mascotToggle) {
    mascotToggle.checked = Boolean(userSettings.showFloatingMascot);
  }
}

function syncQuizBannerModeDesc() {
  if (typeof document === "undefined") return;
  const descEl = document.getElementById("quiz-banner-mode-desc");
  if (descEl) {
    if (userSettings.instantQuizCheck) {
      descEl.innerHTML =
        'Đang bật chế độ <strong>⚡ Chấm ngay khi chọn đáp án</strong>: click chọn A, B, C hoặc D để chấm đúng/sai và lưu kết quả tức thì.';
    } else {
      descEl.innerHTML =
        'Ngay khi ấn <strong>"Kiểm tra"</strong> từng câu trắc nghiệm, kết quả sẽ được lưu tự động vào tài khoản học tập của bạn.';
    }
  }

  const instantToggle = document.getElementById("setting-instant-quiz-toggle");
  if (instantToggle) {
    instantToggle.checked = Boolean(userSettings.instantQuizCheck);
  }
}

function getUserInitialLetter(user) {
  const source = String((user && (user.displayName || user.email)) || "").trim();
  if (!source) return "?";
  const firstChar = Array.from(source)[0] || "?";
  return firstChar.toLocaleUpperCase("vi-VN");
}

function formatAccountJoinDate(user) {
  const rawCreation = user && user.metadata ? user.metadata.creationTime : "";
  if (!rawCreation) return "—";
  const parsed = new Date(rawCreation);
  if (Number.isNaN(parsed.getTime())) return "—";
  return String(parsed.getDate()).padStart(2, "0") + "/" +
    String(parsed.getMonth() + 1).padStart(2, "0") + "/" +
    parsed.getFullYear();
}

function syncSettingsStudentCardUI() {
  if (typeof document === "undefined") return;
  const nameEl = document.getElementById("settings-user-name");
  const emailEl = document.getElementById("settings-user-email");
  const avatarEl = document.getElementById("settings-user-avatar");
  const majorEl = document.getElementById("settings-user-major");
  const progEl = document.getElementById("settings-user-progress");
  const streakEl = document.getElementById("settings-user-streak");
  const joinedEl = document.getElementById("settings-user-joined");

  if (activeStudentUser) {
    const displayName = activeStudentUser.displayName || activeStudentUser.email || "Sinh viên";
    if (nameEl) nameEl.textContent = displayName;
    if (emailEl) emailEl.textContent = activeStudentUser.email || "";
    if (avatarEl) avatarEl.textContent = getUserInitialLetter(activeStudentUser);
    if (joinedEl) joinedEl.textContent = formatAccountJoinDate(activeStudentUser);
  }

  if (majorEl) {
    majorEl.textContent = "🎓 " + (activeStudentMajor || "Chung (Tất cả ngành)");
  }

  if (progEl) {
    const totalLessons = getLessonKeys().length || 10;
    progEl.textContent = completedLessons.size + "/" + totalLessons;
  }

  if (streakEl && typeof getEffectiveStudyStreakDays === "function") {
    streakEl.textContent = getEffectiveStudyStreakDays() + " ngày";
  }
}

function syncAllUserSettingsUI() {
  applyThemeFromSettings();
  syncAudioControlsUI();
  syncFloatingMascotVisibility();
  syncQuizBannerModeDesc();
  syncSettingsStudentCardUI();
  syncBrowserNotifUI();
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function debounce(fn, delayMs) {
  let timerId = null;
  return function () {
    const ctx = this;
    const args = arguments;
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    timerId = setTimeout(function () {
      timerId = null;
      fn.apply(ctx, args);
    }, delayMs);
  };
}

function normalizeRelativeAssetPath(rawPath) {
  const trimmed = String(rawPath || "").trim();
  if (!trimmed) return DEFAULT_SLIDE_PDF_PATH;
  if (
    trimmed.indexOf("./") === 0 ||
    trimmed.indexOf("../") === 0 ||
    trimmed.indexOf("/") === 0 ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }
  return "./" + trimmed;
}

function getLessonKeys() {
  return Object.keys(LESSONS_DATA || {});
}

function resolveLessonChapterId(lessonKey, lessonObj) {
  if (lessonObj && lessonObj.chapterId) return lessonObj.chapterId;
  const badgeStr = (lessonObj && lessonObj.badge) ? lessonObj.badge.toLowerCase() : "";
  const keyStr = String(lessonKey || "").toLowerCase();
  if (keyStr.indexOf("ch1") !== -1 || keyStr.indexOf("chuong_1") !== -1 || badgeStr.indexOf("chương 1") !== -1) {
    return "chuong_1";
  }
  if (keyStr.indexOf("ch2") !== -1 || keyStr.indexOf("chuong_2") !== -1 || badgeStr.indexOf("chương 2") !== -1) {
    return "chuong_2";
  }
  if (keyStr.indexOf("ch3") !== -1 || keyStr.indexOf("chuong_3") !== -1 || badgeStr.indexOf("chương 3") !== -1) {
    return "chuong_3";
  }
  return "chuong_1";
}

function sanitizeCompletedLessonsSet() {
  const validKeys = new Set(getLessonKeys());
  if (validKeys.size === 0) return;
  Array.from(completedLessons).forEach(function (k) {
    if (!validKeys.has(k)) {
      completedLessons.delete(k);
    }
  });
}

function hydrateCompletedLessonsFromProgress(progressMap) {
  const nextSet = new Set();
  Object.keys(progressMap || {}).forEach(function (chapId) {
    const docData = progressMap[chapId];
    if (docData && Array.isArray(docData.completedLessons)) {
      docData.completedLessons.forEach(function (lessonId) {
        nextSet.add(lessonId);
      });
    }
  });
  completedLessons = nextSet;
  sanitizeCompletedLessonsSet();
}

const VIEW_ID_TO_HASH = {
  "view-overview": "overview",
  "view-materials": "materials",
  "view-practice": "practice",
  "view-roadmap": "roadmap",
  "view-journey": "journey",
  "view-companion": "companion",
  "view-settings": "settings"
};

function resolveViewIdFromUrlHash(rawHash) {
  const clean = String(rawHash || "").replace(/^#/, "").trim().toLowerCase();
  if (!clean || clean === "overview" || clean === "trang-chu" || clean === "gioi-thieu") {
    return "view-overview";
  }
  if (clean === "materials" || clean === "hoc-lieu") {
    return "view-materials";
  }
  if (clean === "practice" || clean === "luyen-tap") {
    return "view-practice";
  }
  if (clean === "roadmap" || clean === "lo-trinh") {
    return "view-roadmap";
  }
  if (clean === "journey" || clean === "hanh-trinh-tu-hoc") {
    return "view-journey";
  }
  if (clean === "companion" || clean === "ban-dong-hanh" || clean === "cu-phi") {
    return "view-companion";
  }
  if (clean === "settings" || clean === "cai-dat" || clean === "caidat") {
    return "view-settings";
  }
  return "";
}

function setMobileSidebarOpen(isOpen) {
  const openFlag = Boolean(isOpen);
  const sidebarEl = document.getElementById("main-nav-menu");
  const backdropEl = document.getElementById("sidebar-mobile-backdrop");
  if (sidebarEl) sidebarEl.classList.toggle("is-open", openFlag);
  if (backdropEl) backdropEl.classList.toggle("is-open", openFlag);
  if (!openFlag) setNotificationPanelOpen(false);
}

/**
 * Escape HTML chống XSS và render Markdown chuẩn (tiêu đề ###/####, kẻ ngang ---,
 * danh sách -/1., **đậm**, *nghiêng*, `mã`) cho tin nhắn Cú Phi.
 */
function formatAiSafeRichHtml(rawText) {
  function formatInlineMarkdown(rawSegment) {
    const codeTokens = [];
    let out = escapeHtml(rawSegment).replace(/`([^`\n]+)`/g, function (_, codeInner) {
      const token = "\uE000CODE" + codeTokens.length + "\uE001";
      codeTokens.push('<code class="cuphi-md-code">' + codeInner + '</code>');
      return token;
    });
    out = out.replace(/\*\*([^*\n]+(?:\*(?!\*)[^*\n]*)*)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    out = out.replace(/\uE000CODE(\d+)\uE001/g, function (_, idx) {
      return codeTokens[Number(idx)] || "";
    });
    return out;
  }

  const lines = String(rawText || "").split(/\r?\n/);
  const blocks = [];
  let currentListTag = "";
  let currentListItems = [];

  function flushList() {
    if (currentListItems.length > 0 && currentListTag) {
      blocks.push("<" + currentListTag + ">" + currentListItems.join("") + "</" + currentListTag + ">");
      currentListItems = [];
      currentListTag = "";
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushList();
      blocks.push('<hr class="cuphi-md-hr">');
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const tag = level >= 4 ? "h4" : "h3";
      const cls = level >= 4 ? "cuphi-md-heading is-h4" : "cuphi-md-heading is-h3";
      blocks.push("<" + tag + ' class="' + cls + '">' + formatInlineMarkdown(headingMatch[2]) + "</" + tag + ">");
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•+]\s+(.*)$/);
    if (ulMatch) {
      if (currentListTag && currentListTag !== "ul") flushList();
      currentListTag = "ul";
      currentListItems.push("<li>" + formatInlineMarkdown(ulMatch[1]) + "</li>");
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (olMatch) {
      if (currentListTag && currentListTag !== "ol") flushList();
      currentListTag = "ol";
      currentListItems.push("<li>" + formatInlineMarkdown(olMatch[1]) + "</li>");
      continue;
    }

    flushList();
    blocks.push("<p>" + formatInlineMarkdown(trimmed) + "</p>");
  }
  flushList();

  return blocks.length > 0 ? blocks.join("") : "<p>" + escapeHtml(rawText) + "</p>";
}

const FRIENDLY_AI_CLIENT_ERROR_MSG =
  "Cú Phi đang bận chút xíu hoặc mất kết nối, bạn thử gửi lại sau vài giây nhé!";

/**
 * Gọi Cloudflare Pages Function (/api/ai) kèm Firebase ID Token xác thực tự động.
 * Toàn bộ Gemini API Key được quản lý tập trung phía máy chủ.
 */
async function callServerlessAiEndpoint(payload) {
  let idToken = await getFreshFirebaseIdToken(false);
  if (!idToken) {
    throw new Error("Phiên đăng nhập chưa sẵn sàng để xác thực với dịch vụ AI.");
  }

  async function doPost(token) {
    try {
      return await fetch("./api/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify(payload)
      });
    } catch (netErr) {
      console.warn("[AI Endpoint Network Error]", netErr);
      throw new Error(FRIENDLY_AI_CLIENT_ERROR_MSG);
    }
  }

  let resp = await doPost(idToken);
  if (resp.status === 401) {
    const refreshedToken = await getFreshFirebaseIdToken(true);
    if (refreshedToken && refreshedToken !== idToken) {
      resp = await doPost(refreshedToken);
    }
  }

  const data = await resp.json().catch(function () { return null; });
  if (!resp.ok || !data || data.ok !== true) {
    const rawServerError = (data && typeof data.error === "string") ? data.error.trim() : "";
    const looksTechnicalKeyError = /api\s*key|key\s*cá\s*nhân|cloudflare|geo_blocked|x-custom|rate\s*limit/i.test(rawServerError);
    const friendlyMsg = (rawServerError && !looksTechnicalKeyError)
      ? rawServerError
      : FRIENDLY_AI_CLIENT_ERROR_MSG;

    console.warn("[CuPhi AI]", {
      status: resp.status,
      errorCode: (data && (data.errorCode || data.code)) || null,
      colo: (data && data.colo) || null,
      serverKeyCount: (data && typeof data.serverKeyCount === "number") ? data.serverKeyCount : null,
      model: (data && data.model) || null,
      providerStatus: (data && data.providerStatus !== undefined) ? data.providerStatus : null
    });

    const errObj = new Error(friendlyMsg);
    errObj.status = resp.status;
    errObj.code = (data && (data.errorCode || data.code)) || "";
    errObj.errorCode = errObj.code;
    throw errObj;
  }

  return data;
}

function switchDashboardView(targetViewId, options) {
  const opts = options || {};
  const isCompanionView = targetViewId === "view-companion";
  currentActiveViewId = targetViewId;
  document.querySelectorAll(".dashboard-view-section").forEach(function (sec) {
    sec.classList.toggle("is-active-view", sec.id === targetViewId);
  });
  document.querySelectorAll(".sidebar-nav-item").forEach(function (btn) {
    const viewAttr = btn.getAttribute("data-target-view");
    btn.classList.toggle("active", viewAttr === targetViewId);
  });
  setMobileSidebarOpen(false);
  const mainCanvas = document.getElementById("edtech-main-canvas");
  if (mainCanvas) {
    mainCanvas.scrollTop = 0;
    mainCanvas.classList.toggle("is-companion-mode", isCompanionView);
    mainCanvas.classList.toggle("is-settings-mode", targetViewId === "view-settings");
  }

  syncFloatingMascotVisibility();
  if (isCompanionView) {
    if (aiTutorState.isOpen || aiTutorState.isFullscreen) {
      setAiTutorPanelOpen(false);
    }
    syncCompanionWorkspaceUI();
  } else {
    syncCuPhiSpeechBubbleVisibility();
  }
  syncCommunitySubscriptionLifecycle();
  if (targetViewId === "view-settings") {
    syncAllUserSettingsUI();
  }

  const targetHash = VIEW_ID_TO_HASH[targetViewId];
  if (targetHash && !opts.skipHashUpdate && typeof window !== "undefined" && window.history && window.history.replaceState) {
    const nextHashStr = "#" + targetHash;
    if (window.location.hash !== nextHashStr) {
      window.history.replaceState(null, "", nextHashStr);
    }
  }

  if (targetViewId === "view-materials" && !opts.skipSlideRender) {
    const pdfPanel = document.getElementById("tab-panel-pdf");
    if (pdfPanel && pdfPanel.classList.contains("active")) {
      const lesson = LESSONS_DATA[currentLessonId] || null;
      const entry = getPdfCacheEntry(activePdfSource);
      loadAndRenderPdfSource(activePdfSource, lesson, entry.currentPage, false);
    }
  }

  if (targetViewId === "view-overview" && !opts.skipRoadmapAnim && getLessonKeys().length > 0) {
    triggerOverviewRoadmapAnimation();
  }

  if (targetViewId === "view-materials") {
    updateCuPhiSpeechBubble("materials");
  }

  updateAiTutorContextBadge();
}

function renderCurrentDateFormatted() {
  const days = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const now = new Date();
  const formatted = days[now.getDay()] + ", ngày " +
    String(now.getDate()).padStart(2, "0") + "/" +
    String(now.getMonth() + 1).padStart(2, "0") + "/" +
    now.getFullYear();

  const headerDateEl = document.getElementById("header-current-date");
  const overviewDateEl = document.getElementById("overview-current-date");
  if (headerDateEl) headerDateEl.textContent = formatted;
  if (overviewDateEl) overviewDateEl.textContent = formatted + " • Học kỳ I năm học 2026 - 2027";
}

/**
 * Hiển thị thông tin tài khoản Google thật từ Firebase Auth
 */
function syncStudentIdentityUI(user) {
  const welcomeNameEl = document.getElementById("overview-student-name");
  const guardNameEl = document.getElementById("guard-user-name");
  const guardEmailEl = document.getElementById("guard-user-email");
  const guardAvatarEl = document.getElementById("guard-user-avatar");

  if (!user) return;

  const displayName = user.displayName || user.email || "Sinh viên";
  if (welcomeNameEl) welcomeNameEl.textContent = displayName;
  if (guardNameEl) guardNameEl.textContent = displayName;
  if (guardEmailEl) guardEmailEl.textContent = user.email || "";
  if (guardAvatarEl) {
    guardAvatarEl.src = user.photoURL || DEFAULT_AVATAR_SVG;
    guardAvatarEl.onerror = function () {
      guardAvatarEl.src = DEFAULT_AVATAR_SVG;
    };
  }
  syncSettingsStudentCardUI();
  updateCuPhiSpeechBubble("welcome");
}

function resolveOverviewInProgressLessonId(lessonKeys) {
  if (!lessonKeys || lessonKeys.length === 0) return "";
  if (completedLessons.size >= lessonKeys.length) return "";

  if (
    lastReadingState &&
    lastReadingState.lessonId &&
    LESSONS_DATA[lastReadingState.lessonId] &&
    !completedLessons.has(lastReadingState.lessonId) &&
    isLessonUnlocked(lastReadingState.lessonId)
  ) {
    return lastReadingState.lessonId;
  }

  if (
    currentLessonId &&
    LESSONS_DATA[currentLessonId] &&
    !completedLessons.has(currentLessonId) &&
    isLessonUnlocked(currentLessonId)
  ) {
    return currentLessonId;
  }

  for (let i = 0; i < lessonKeys.length; i++) {
    if (!completedLessons.has(lessonKeys[i]) && isLessonUnlocked(lessonKeys[i])) {
      return lessonKeys[i];
    }
  }
  return "";
}

function getShortRoadmapChapterTag(lessonKey, lessonObj) {
  const chapId = resolveLessonChapterId(lessonKey, lessonObj);
  if (chapId === "chuong_1") return "Ch.1";
  if (chapId === "chuong_2") return "Ch.2";
  if (chapId === "chuong_3") return "Ch.3";
  return "CĐ";
}

function renderOverviewPathwayCards() {
  const gridEl = document.getElementById("overview-pathway-grid");
  const headingEl = document.getElementById("overview-pathway-heading");
  const railNodesEl = document.getElementById("overview-roadmap-nodes");
  const railInnerEl = document.getElementById("overview-roadmap-rail-inner");
  const railFillEl = document.getElementById("roadmap-rail-fill");
  const statusPillEl = document.getElementById("roadmap-rail-status-pill");
  const lessonKeys = getLessonKeys();
  const totalCount = lessonKeys.length;

  if (headingEl) {
    headingEl.textContent = "Lộ trình " + (totalCount || 10) + " Chuyên đề Trọng tâm Giáo trình Bộ GD&ĐT";
  }

  if (totalCount === 0) return;

  const inProgressId = resolveOverviewInProgressLessonId(lessonKeys);
  let doneCount = 0;
  let highestDoneIdx = -1;
  let currentIdx = -1;

  lessonKeys.forEach(function (key, idx) {
    if (completedLessons.has(key)) {
      doneCount += 1;
      highestDoneIdx = idx;
    }
    if (key === inProgressId) {
      currentIdx = idx;
    }
  });

  // Tính bề rộng đích cho thanh tiến độ ngang từ mép trái tới đúng tâm nút bài đã hoàn thành / đang học dở
  let targetWidthPct = 0;
  if (doneCount >= totalCount) {
    targetWidthPct = 100;
  } else {
    const reachIdx = Math.max(highestDoneIdx, currentIdx, 0);
    targetWidthPct = Number((((reachIdx + 0.5) / totalCount) * 100).toFixed(2));
  }

  if (statusPillEl) {
    statusPillEl.textContent = doneCount + " / " + totalCount + " chuyên đề hoàn thành";
  }
  if (railInnerEl) {
    railInnerEl.style.setProperty("--roadmap-node-count", String(totalCount));
  }
  if (railFillEl) {
    railFillEl.style.setProperty("--roadmap-target-width", targetWidthPct + "%");
  }

  if (railNodesEl) {
    railNodesEl.innerHTML = lessonKeys.map(function (key, idx) {
      const item = LESSONS_DATA[key] || {};
      const isDone = completedLessons.has(key);
      const unlocked = isDone || isLessonUnlocked(key);
      const isLocked = !unlocked;
      const isCurrent = !isDone && !isLocked && key === inProgressId;
      const stateClass = isDone
        ? "is-done"
        : (isLocked ? "is-soft-locked" : (isCurrent ? "is-current" : "is-pending"));
      const chapNum = getChapterNumber(resolveLessonChapterId(key, item));
      const lockCond = isLocked ? getSoftLockConditionText(chapNum) : "";
      const statusText = isDone
        ? "Đã hoàn thành"
        : (isLocked ? "Khóa mềm: " + lockCond : (isCurrent ? "Đang học dở" : "Chưa học"));
      const shortChap = getShortRoadmapChapterTag(key, item);
      const safeTitle = escapeHtml(item.title || key);
      return (
        '<button type="button" role="listitem" class="roadmap-node-btn ' + stateClass + '"' +
          ' data-roadmap-lesson="' + escapeHtml(key) + '"' +
          ' style="--node-idx:' + idx + ';"' +
          ' title="Chuyên đề ' + (idx + 1) + ': ' + safeTitle + ' (' + escapeHtml(statusText) + ')"' +
          ' aria-label="Mở chuyên đề ' + (idx + 1) + ': ' + safeTitle + ' - ' + escapeHtml(statusText) + '">' +
          '<span class="roadmap-node-circle" aria-hidden="true">' + (isDone ? "✓" : (isLocked ? "🔒" : (idx + 1))) + '</span>' +
          '<span class="roadmap-node-label">Bài ' + (idx + 1) + '</span>' +
          '<span class="roadmap-node-sub">' + shortChap + '</span>' +
        '</button>'
      );
    }).join("");
  }

  if (!gridEl) return;

  gridEl.innerHTML = lessonKeys.map(function (key, idx) {
    const item = LESSONS_DATA[key] || {};
    const isDone = completedLessons.has(key);
    const unlocked = isDone || isLessonUnlocked(key);
    const isLocked = !unlocked;
    const isCurrent = !isDone && !isLocked && key === inProgressId;
    const stateClass = isDone
      ? "is-done"
      : (isLocked ? "is-soft-locked" : (isCurrent ? "is-current" : "is-pending"));
    const chapNum = getChapterNumber(resolveLessonChapterId(key, item));
    const lockHintHtml = isLocked
      ? '<div class="soft-lock-condition-hint">' + escapeHtml(getSoftLockConditionText(chapNum)) + '</div>'
      : "";
    const statusPillHtml = isDone
      ? '<span class="pathway-status-pill is-done">✓ Đã hoàn thành</span>'
      : (isLocked
          ? '<span class="pathway-status-pill is-locked">🔒 Khóa mềm</span>'
          : (isCurrent
              ? '<span class="pathway-status-pill is-current">● Đang học dở</span>'
              : '<span class="pathway-status-pill is-pending">○ Chưa học</span>'));
    const badgeText = item.badge || ("Chuyên đề " + (idx + 1));
    const startPg = item.slideStartPage || 1;
    const descText = item.shortDesc || item.summary || ("Bắt đầu tại Slide trang " + startPg);
    return (
      '<button type="button" class="pathway-lesson-card ' + stateClass + '" data-pathway-lesson="' + escapeHtml(key) + '" style="--card-idx:' + idx + ';">' +
        '<div class="pathway-card-left">' +
          '<span class="pathway-number-circle">' + (isDone ? "✓" : (isLocked ? "🔒" : (idx + 1))) + '</span>' +
          '<div class="pathway-card-text">' +
            '<div class="pathway-card-meta-row">' +
              '<span class="pathway-card-kicker">' + escapeHtml(badgeText) + " • Slide trang " + startPg + '</span>' +
              statusPillHtml +
            '</div>' +
            '<div class="pathway-card-title">' + escapeHtml(item.title || key) + '</div>' +
            '<div class="pathway-card-desc">' + escapeHtml(descText) + '</div>' +
            lockHintHtml +
          '</div>' +
        '</div>' +
        '<span class="pathway-arrow" aria-hidden="true">&gt;</span>' +
      '</button>'
    );
  }).join("");
}

/**
 * Kích hoạt lại animation chạy từ trái sang phải cho thanh mạch tiến độ ngang
 * và 10 thẻ chuyên đề mỗi khi mở mục "1. Tổng quan".
 */
function triggerOverviewRoadmapAnimation() {
  const lessonKeys = getLessonKeys();
  if (lessonKeys.length === 0) return;

  renderOverviewPathwayCards();

  const roadmapContainer = document.getElementById("gioi-thieu");
  if (!roadmapContainer) return;

  if (overviewRoadmapAnimRafId !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(overviewRoadmapAnimRafId);
    overviewRoadmapAnimRafId = null;
  }

  roadmapContainer.classList.remove("is-roadmap-animating");
  roadmapContainer.classList.add("is-roadmap-reset");
  void roadmapContainer.offsetWidth;

  if (typeof requestAnimationFrame === "function") {
    overviewRoadmapAnimRafId = requestAnimationFrame(function () {
      overviewRoadmapAnimRafId = null;
      roadmapContainer.classList.remove("is-roadmap-reset");
      void roadmapContainer.offsetWidth;
      roadmapContainer.classList.add("is-roadmap-animating");
    });
  } else {
    roadmapContainer.classList.remove("is-roadmap-reset");
    roadmapContainer.classList.add("is-roadmap-animating");
  }
}

function renderRoadmapChapters() {
  const container = document.getElementById("chapters-roadmap-grid");
  if (!container) return;

  const lessonKeys = getLessonKeys();

  container.innerHTML = CURRICULUM_CHAPTERS_META.map(function (chap, idx) {
    const chapNum = idx + 1;
    const chapLessonKeys = lessonKeys.filter(function (k) {
      return resolveLessonChapterId(k, LESSONS_DATA[k]) === chap.chapterId;
    });
    const firstLessonKey = chapLessonKeys[0] || lessonKeys[0] || "";
    const doneInChap = chapLessonKeys.filter(function (k) { return completedLessons.has(k); }).length;
    const unlocked = isChapterUnlocked(chap.chapterId);
    const isBypassed = unlocked && progressionState.bypassedChapters.indexOf(chap.chapterId) !== -1;

    let softLockNoticeHtml = "";
    if (!unlocked && chapNum > 1) {
      const prevChapId = getChapterIdByNum(chapNum - 1);
      const prevMetrics = getChapterMasteryMetrics(prevChapId);
      softLockNoticeHtml =
        '<div class="chapter-softlock-notice">' +
          '<strong>🔒 ' + escapeHtml(getSoftLockConditionText(chapNum)) + '</strong>' +
          '<span>Hiện tại Chương ' + (chapNum - 1) + ': Lý thuyết ' + prevMetrics.completedCount + '/' + prevMetrics.totalLessons +
          ' bài • Trắc nghiệm ' + prevMetrics.bestScore10.toFixed(1) + '/6.0đ</span>' +
        '</div>';
    }

    const topicsListHtml = chapLessonKeys.length > 0
      ? chapLessonKeys.map(function (k) {
          const item = LESSONS_DATA[k] || {};
          const isDone = completedLessons.has(k);
          const pgInfo = item.slideStartPage ? (" (Tr." + item.slideStartPage + ")") : "";
          const linkClass = "roadmap-lesson-link-btn select-chapter-shortcut" +
            (isDone ? " is-done" : (!unlocked ? " is-soft-locked" : ""));
          const actionLabel = unlocked ? "Mở bài →" : "🔒 Khóa mềm";
          const actionColor = unlocked ? "var(--color-primary-active)" : "#92400E";
          return (
            '<li>' +
              '<button type="button" class="' + linkClass + '" data-lesson-target="' + k + '">' +
                '<span>' + (isDone ? "✓ " : (!unlocked ? "🔒 " : "• ")) + escapeHtml((item.title || k) + pgInfo) + '</span>' +
                '<span style="font-size:0.75rem;color:' + actionColor + ';white-space:nowrap;">' + actionLabel + '</span>' +
              '</button>' +
            '</li>'
          );
        }).join("")
      : "<li>• Đang cập nhật chuyên đề cho chương này</li>";

    const statusBadgeHtml = !unlocked
      ? '<span class="soft-lock-badge">🔒 Khóa mềm</span>'
      : (isBypassed
          ? '<span class="chapter-bypassed-badge">🔓 Đã mở học trước</span>'
          : '<span class="academic-badge">' + doneInChap + "/" + chapLessonKeys.length + " hoàn thành</span>");

    const btnClass = unlocked
      ? "btn btn-primary btn-sm chapter-start-btn select-chapter-shortcut"
      : "btn btn-secondary btn-sm chapter-start-btn select-chapter-shortcut";
    const footerBtnText = unlocked
      ? ("Vào học Chương " + chapNum + " →")
      : ("🔒 Mở khóa Chương " + chapNum);

    return (
      '<article class="chapter-overview-card' + (!unlocked ? " is-soft-locked" : "") + '">' +
        '<div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">' +
            '<span class="chapter-number-tag">' + chap.tagLabel + '</span>' +
            statusBadgeHtml +
          '</div>' +
          '<h3 class="chapter-card-title">' + chap.title + '</h3>' +
          '<ul class="chapter-topic-list">' + topicsListHtml + '</ul>' +
          softLockNoticeHtml +
        '</div>' +
        '<div class="chapter-card-footer">' +
          '<span style="font-size:0.8rem;color:var(--text-muted);font-weight:600;">' +
            String(chapLessonKeys.length).padStart(2, "0") + " Chuyên đề • " + chap.pagesRange +
          '</span>' +
          '<button type="button" class="' + btnClass + '" data-lesson-target="' + firstLessonKey + '">' +
            footerBtnText +
          '</button>' +
        '</div>' +
      '</article>'
    );
  }).join("");
}

function syncHorizontalLessonToolbar(lessonId) {
  const lessonKeys = getLessonKeys();
  const selectEl = document.getElementById("lesson-selector-dropdown");

  if (selectEl) {
    selectEl.innerHTML = lessonKeys.map(function (key) {
      const item = LESSONS_DATA[key] || {};
      const isDone = completedLessons.has(key);
      const isLocked = !isDone && !isLessonUnlocked(key);
      const checkPrefix = isDone ? "✓ " : (isLocked ? "🔒 " : "○ ");
      const chapPrefix = item.badge ? (item.badge.split("•")[0].trim() + " — ") : "";
      const pgSuffix = item.slideStartPage ? (" [Slide tr." + item.slideStartPage + "]") : "";
      const lockSuffix = isLocked ? " (Khóa mềm)" : "";
      const selectedAttr = (key === lessonId) ? " selected" : "";
      return '<option value="' + key + '"' + selectedAttr + '>' + checkPrefix + chapPrefix + (item.title || key) + pgSuffix + lockSuffix + '</option>';
    }).join("");
    selectEl.value = lessonId;
  }

  const currentIdx = lessonKeys.indexOf(lessonId);
  const prevBtn = document.getElementById("prev-lesson-btn");
  const nextBtn = document.getElementById("next-lesson-btn");
  if (prevBtn) prevBtn.disabled = (currentIdx <= 0);
  if (nextBtn) {
    const hasNext = (currentIdx !== -1 && currentIdx < lessonKeys.length - 1);
    nextBtn.disabled = !hasNext;
    if (hasNext) {
      const nextKey = lessonKeys[currentIdx + 1];
      const nextLocked = !completedLessons.has(nextKey) && !isLessonUnlocked(nextKey);
      nextBtn.textContent = nextLocked ? "Bài tiếp theo 🔒 →" : "Bài tiếp theo →";
      nextBtn.title = nextLocked
        ? getSoftLockConditionText(getChapterNumber(resolveLessonChapterId(nextKey, LESSONS_DATA[nextKey])))
        : "Chuyển sang bài học tiếp theo";
    } else {
      nextBtn.textContent = "Bài tiếp theo →";
      nextBtn.title = "";
    }
  }

  const completeBtnLabel = document.getElementById("complete-btn-label");
  const completeBtn = document.getElementById("toggle-complete-lesson-btn");
  if (completeBtn && completeBtnLabel) {
    if (completedLessons.has(lessonId)) {
      completeBtnLabel.textContent = "✓ Đã hoàn thành";
      completeBtn.className = "btn btn-success btn-sm";
    } else {
      completeBtnLabel.textContent = "Đánh dấu hoàn thành";
      completeBtn.className = "btn btn-primary btn-sm";
    }
  }
}

function renderSummaryReader(lessonId) {
  const lesson = LESSONS_DATA[lessonId];
  const readerEl = document.getElementById("summary-reader");
  if (!readerEl || !lesson) return;

  readerEl.innerHTML = lesson.summaryHtml || (
    '<div class="summary-doc-header">' +
      '<span class="summary-kicker">' + (lesson.badge || "Chuyên đề") + '</span>' +
      '<h2>' + (lesson.title || lessonId) + '</h2>' +
      '<p class="summary-lead">' + (lesson.summary || lesson.shortDesc || "") + '</p>' +
    '</div>'
  );
}

/* ============================================================================
   MULTI-SOURCE NATIVE PDF VIEWER (SLIDE BÀI GIẢNG & GIÁO TRÌNH BỘ GD&ĐT)
   ============================================================================ */

function normalizePdfSource(sourceKey) {
  return sourceKey === "book" ? "book" : "slide";
}

function getPdfCacheEntry(sourceKey) {
  return pdfCache[normalizePdfSource(sourceKey)];
}

function getLessonSlideRange(lessonObj) {
  const start = Math.max(1, Number(lessonObj && lessonObj.slideStartPage) || 1);
  const end = Math.max(start, Number(lessonObj && lessonObj.slideEndPage) || pdfCache.slide.totalPages);
  return { start: start, end: end };
}

function getLessonBookRange(lessonObj) {
  const start = Math.max(1, Number(lessonObj && lessonObj.bookStartPage) || 1);
  const end = Math.max(start, Number(lessonObj && lessonObj.bookEndPage) || pdfCache.book.totalPages);
  const printPages = String((lessonObj && lessonObj.bookPrintPages) || "").trim();
  return { start: start, end: end, printPages: printPages };
}

function updateActiveLessonMetaLabel() {
  const pagesEl = document.getElementById("active-lesson-pages-meta");
  if (!pagesEl) return;
  const lesson = LESSONS_DATA[currentLessonId];
  if (!lesson) return;

  const slideRange = getLessonSlideRange(lesson);
  const bookRange = getLessonBookRange(lesson);
  const printSuffix = bookRange.printPages ? (" (Sách tr. " + bookRange.printPages + ")") : "";

  if (activeMaterialTabMode === "slide") {
    pagesEl.textContent =
      "Slide bài giảng: Trang " + slideRange.start + " – " + slideRange.end + " / " + pdfCache.slide.totalPages;
  } else if (activeMaterialTabMode === "book") {
    pagesEl.textContent =
      "Giáo trình Bộ GD&ĐT: Trang PDF " + bookRange.start + " – " + bookRange.end + " / " + pdfCache.book.totalPages + printSuffix;
  } else {
    pagesEl.textContent =
      "Slide tr. " + slideRange.start + "–" + slideRange.end +
      " • Giáo trình PDF tr. " + bookRange.start + "–" + bookRange.end + printSuffix;
  }
}

function syncPdfViewerChrome(sourceKey, lessonObj) {
  const key = normalizePdfSource(sourceKey);
  const lesson = lessonObj || LESSONS_DATA[currentLessonId] || {};
  const slideRange = getLessonSlideRange(lesson);
  const bookRange = getLessonBookRange(lesson);

  const viewerCard = document.getElementById("native-slide-viewer-container");
  const pathLabelEl = document.getElementById("pdf-filename-label");
  const prevPageBtn = document.getElementById("pdf-prev-page-btn");
  const nextPageBtn = document.getElementById("pdf-next-page-btn");
  const loadingEl = document.getElementById("pdf-loading-indicator");
  const hintSecondaryEl = document.getElementById("pdf-footer-hint-secondary");

  if (viewerCard) {
    viewerCard.setAttribute("data-pdf-source", key);
  }

  if (key === "book") {
    const printInfo = bookRange.printPages ? (" • Sách in tr. " + bookRange.printPages) : "";
    if (pathLabelEl) {
      pathLabelEl.textContent =
        "Giáo trình chuẩn Bộ GD&ĐT • PDF tr. " + bookRange.start + " – " + bookRange.end + printInfo;
    }
    if (prevPageBtn) prevPageBtn.textContent = "← Trang trước";
    if (nextPageBtn) nextPageBtn.textContent = "Trang tiếp →";
    if (loadingEl) loadingEl.textContent = "⏳ Đang tải trang giáo trình...";
    if (hintSecondaryEl) {
      hintSecondaryEl.textContent =
        "Bản scan trang đôi Giáo trình Bộ GD&ĐT (231 trang PDF tương ứng 459 trang sách in).";
    }
  } else {
    if (pathLabelEl) {
      pathLabelEl.textContent =
        "Slide bài giảng • Mục từ trang " + slideRange.start + " – " + slideRange.end;
    }
    if (prevPageBtn) prevPageBtn.textContent = "← Slide trước";
    if (nextPageBtn) nextPageBtn.textContent = "Slide tiếp →";
    if (loadingEl) loadingEl.textContent = "⏳ Đang tải trang slide...";
    if (hintSecondaryEl) {
      hintSecondaryEl.textContent =
        "Chuyển đổi chuyên đề sẽ tự động nhảy tới đúng trang mở đầu của mục học tương ứng.";
    }
  }
}

function findLessonByPdfPage(pageNum, sourceKey) {
  const key = normalizePdfSource(sourceKey);
  const keys = getLessonKeys();
  let matchedKey = keys[0];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const item = LESSONS_DATA[k];
    const startPg = key === "book"
      ? Number((item && item.bookStartPage) || 1)
      : Number((item && item.slideStartPage) || 1);
    if (pageNum >= startPg) {
      matchedKey = k;
    }
  }
  return LESSONS_DATA[matchedKey] || LESSONS_DATA[currentLessonId] || {};
}

function syncSlideToolbarUI() {
  const entry = getPdfCacheEntry(activePdfSource);
  const pageInput = document.getElementById("pdf-page-input");
  const totalPagesEl = document.getElementById("pdf-total-pages");
  const prevPageBtn = document.getElementById("pdf-prev-page-btn");
  const nextPageBtn = document.getElementById("pdf-next-page-btn");
  const zoomTextEl = document.getElementById("pdf-zoom-level-text");

  if (pageInput) {
    pageInput.max = entry.totalPages;
    pageInput.value = entry.currentPage;
  }
  if (totalPagesEl) totalPagesEl.textContent = entry.totalPages;
  if (prevPageBtn) prevPageBtn.disabled = (entry.currentPage <= 1);
  if (nextPageBtn) nextPageBtn.disabled = (entry.currentPage >= entry.totalPages);
  if (zoomTextEl) zoomTextEl.textContent = Math.round(entry.zoom * 100) + "%";
}

let lastRenderedPdfPageTag = "";
let lastRenderedFullscreenStageSize = { width: 0, height: 0 };

function isPdfViewerFullscreen() {
  const viewerCard = document.getElementById("native-slide-viewer-container");
  const fsEl = document.fullscreenElement;
  return Boolean(fsEl && viewerCard && (fsEl === viewerCard || viewerCard.contains(fsEl)));
}

function getPdfStageAvailableSize(stage) {
  const cs = window.getComputedStyle ? window.getComputedStyle(stage) : null;
  const padX = cs
    ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    : 40;
  const padY = cs
    ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
    : 32;
  return {
    width: Math.max(240, (stage.clientWidth || 900) - padX),
    height: Math.max(180, (stage.clientHeight || 600) - padY)
  };
}

function resetPdfStageScroll(resetHorizontal) {
  const stage = document.getElementById("pdf-canvas-stage");
  if (!stage) return;
  stage.scrollTop = 0;
  if (resetHorizontal) {
    stage.scrollLeft = 0;
  }
}

function renderVirtualHiDPISlideToCanvas(pageNum, sourceKey) {
  const key = normalizePdfSource(sourceKey || activePdfSource);
  const entry = getPdfCacheEntry(key);
  const canvas = document.getElementById("pdf-render-canvas");
  const stage = document.getElementById("pdf-canvas-stage");
  if (!canvas || !stage) return;

  const matchedLesson = findLessonByPdfPage(pageNum, key);
  const startPg = key === "book"
    ? Number(matchedLesson.bookStartPage || 1)
    : Number(matchedLesson.slideStartPage || 1);
  const pageOffset = Math.max(1, pageNum - startPg + 1);

  const avail = getPdfStageAvailableSize(stage);
  const inFullscreen = isPdfViewerFullscreen();
  const baseWidth = inFullscreen
    ? Math.min(avail.width, avail.height * (16 / 9))
    : Math.max(320, avail.width);
  const cssWidth = Math.floor(baseWidth * entry.zoom);
  const cssHeight = Math.floor(cssWidth * (9 / 16));
  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.floor(cssWidth * dpr);
  canvas.height = Math.floor(cssHeight * dpr);
  canvas.style.width = cssWidth + "px";
  canvas.style.height = cssHeight + "px";

  const pageTag = key + ":" + pageNum;
  if (pageTag !== lastRenderedPdfPageTag) {
    lastRenderedPdfPageTag = pageTag;
    resetPdfStageScroll(false);
  } else if (Math.abs(entry.zoom - 1) < 0.001) {
    resetPdfStageScroll(true);
  }

  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const grad = ctx.createLinearGradient(0, 0, cssWidth, 0);
  if (key === "book") {
    grad.addColorStop(0, "#78350F");
    grad.addColorStop(1, "#B45309");
  } else {
    grad.addColorStop(0, "#1E3A8A");
    grad.addColorStop(1, "#2563EB");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cssWidth, Math.round(cssHeight * 0.14));

  const scaleUnit = cssWidth / 960;

  ctx.fillStyle = key === "book" ? "#FEF3C7" : "#DBEAFE";
  ctx.font = "700 " + Math.round(13 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";
  ctx.fillText(
    (key === "book" ? "GIÁO TRÌNH BỘ GD&ĐT • " : "SLIDE BÀI GIẢNG (PHI1001) • ") +
      (matchedLesson.badge || "CHƯƠNG HỌC").toUpperCase(),
    Math.round(36 * scaleUnit),
    Math.round(28 * scaleUnit)
  );

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 " + Math.round(21 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";
  const titleStr = (matchedLesson.title || "Chuyên đề Triết học Mác - Lênin").slice(0, 68);
  ctx.fillText(titleStr, Math.round(36 * scaleUnit), Math.round(56 * scaleUnit));

  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  const badgeW = Math.round(150 * scaleUnit);
  const badgeH = Math.round(34 * scaleUnit);
  const badgeX = cssWidth - badgeW - Math.round(28 * scaleUnit);
  const badgeY = Math.round(22 * scaleUnit);
  ctx.fillRect(badgeX, badgeY, badgeW, badgeH);

  ctx.fillStyle = "#FDE68A";
  ctx.font = "800 " + Math.round(14 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";
  ctx.fillText(
    "TRANG " + pageNum + " / " + entry.totalPages,
    badgeX + Math.round(18 * scaleUnit),
    badgeY + Math.round(22 * scaleUnit)
  );

  const cardX = Math.round(36 * scaleUnit);
  const cardY = Math.round(cssHeight * 0.19);
  const cardW = cssWidth - Math.round(72 * scaleUnit);
  const cardH = Math.round(cssHeight * 0.67);

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cardX, cardY, cardW, cardH);

  ctx.fillStyle = key === "book" ? "#D97706" : "#2563EB";
  ctx.fillRect(cardX, cardY, Math.round(6 * scaleUnit), cardH);

  ctx.fillStyle = key === "book" ? "#78350F" : "#1E3A8A";
  ctx.font = "800 " + Math.round(18 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";
  ctx.fillText(
    (key === "book" ? "Trang Giáo trình #" : "Slide #") + pageOffset + " của chuyên đề (Bắt đầu từ trang PDF " + startPg + ")",
    cardX + Math.round(24 * scaleUnit),
    cardY + Math.round(36 * scaleUnit)
  );

  const summaryText = matchedLesson.summary || matchedLesson.shortDesc || "";
  const sentences = summaryText.split(/[.;]/).map(function (s) { return s.trim(); }).filter(Boolean);

  ctx.fillStyle = "#0F172A";
  ctx.font = "600 " + Math.round(15 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";

  let curY = cardY + Math.round(74 * scaleUnit);
  sentences.forEach(function (line, idx) {
    const bulletText = (idx + 1) + ". " + line + ".";
    const words = bulletText.split(" ");
    let currentLine = "";
    const maxW = cardW - Math.round(52 * scaleUnit);

    for (let n = 0; n < words.length; n++) {
      const testLine = currentLine + words[n] + " ";
      if (ctx.measureText(testLine).width > maxW && n > 0) {
        ctx.fillText(currentLine, cardX + Math.round(26 * scaleUnit), curY);
        currentLine = "    " + words[n] + " ";
        curY += Math.round(25 * scaleUnit);
      } else {
        currentLine = testLine;
      }
    }
    ctx.fillText(currentLine, cardX + Math.round(26 * scaleUnit), curY);
    curY += Math.round(34 * scaleUnit);
  });

  ctx.fillStyle = "#64748B";
  ctx.font = "600 " + Math.round(12 * scaleUnit) + "px 'Be Vietnam Pro', sans-serif";
  ctx.fillText(
    "Không tìm thấy tệp PDF tại " + normalizeRelativeAssetPath(entry.url) + " — Đang hiển thị bản tóm tắt trực quan.",
    Math.round(36 * scaleUnit),
    cssHeight - Math.round(16 * scaleUnit)
  );

  ctx.restore();
}

async function renderPdfPageForSource(pageNum, sourceKey) {
  const key = normalizePdfSource(sourceKey || activePdfSource);
  const entry = getPdfCacheEntry(key);
  const safePage = Math.max(1, Math.min(entry.totalPages, Number(pageNum) || 1));
  entry.currentPage = safePage;

  if (activePdfSource !== key) return;
  syncSlideToolbarUI();

  const loadingEl = document.getElementById("pdf-loading-indicator");
  const canvas = document.getElementById("pdf-render-canvas");
  const stage = document.getElementById("pdf-canvas-stage");
  if (!canvas || !stage) return;

  if (!entry.doc || entry.fallback) {
    renderVirtualHiDPISlideToCanvas(safePage, key);
    return;
  }

  const renderGen = ++pdfRenderGeneration;
  isPageRendering = true;
  if (loadingEl) loadingEl.classList.add("is-loading");

  try {
    const page = await entry.doc.getPage(safePage);
    if (renderGen !== pdfRenderGeneration || activePdfSource !== key) {
      return;
    }

    const viewportAt1 = page.getViewport({ scale: 1 });
    const avail = getPdfStageAvailableSize(stage);
    const inFullscreen = isPdfViewerFullscreen();
    const baseScale = inFullscreen
      ? Math.min(avail.width / viewportAt1.width, avail.height / viewportAt1.height)
      : Math.max(320, avail.width) / viewportAt1.width;
    const targetScale = baseScale * entry.zoom;
    const viewport = page.getViewport({ scale: targetScale });

    const cssWidth = Math.floor(viewport.width);
    const cssHeight = Math.floor(viewport.height);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = cssWidth + "px";
    canvas.style.height = cssHeight + "px";

    if (inFullscreen) {
      lastRenderedFullscreenStageSize = {
        width: stage.clientWidth || 0,
        height: stage.clientHeight || 0
      };
    }

    const pageTag = key + ":" + safePage;
    if (pageTag !== lastRenderedPdfPageTag) {
      lastRenderedPdfPageTag = pageTag;
      resetPdfStageScroll(false);
    } else if (Math.abs(entry.zoom - 1) < 0.001) {
      resetPdfStageScroll(true);
    }

    const ctx = canvas.getContext("2d");
    const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;

    if (activeRenderTask && typeof activeRenderTask.cancel === "function") {
      try { activeRenderTask.cancel(); } catch (e) {}
    }

    activeRenderTask = page.render({
      canvasContext: ctx,
      transform: transform,
      viewport: viewport
    });

    await activeRenderTask.promise;
  } catch (err) {
    if (err && err.name !== "RenderingCancelledException" && activePdfSource === key) {
      renderVirtualHiDPISlideToCanvas(safePage, key);
    }
  } finally {
    if (renderGen === pdfRenderGeneration) {
      isPageRendering = false;
      if (loadingEl) loadingEl.classList.remove("is-loading");
      if (pendingRenderRequest !== null) {
        const nextReq = pendingRenderRequest;
        pendingRenderRequest = null;
        if (nextReq.sourceKey === activePdfSource) {
          renderPdfPageForSource(nextReq.pageNum, nextReq.sourceKey);
        }
      }
    }
  }
}

function queueRenderSlidePage(pageNum, shouldSaveReading, explicitSourceKey) {
  const key = normalizePdfSource(explicitSourceKey || activePdfSource);
  const entry = getPdfCacheEntry(key);
  const targetPage = Math.max(1, Math.min(entry.totalPages, Number(pageNum) || 1));
  entry.currentPage = targetPage;

  if (activePdfSource === key) {
    syncSlideToolbarUI();
    updateAiTutorContextBadge();
  }

  if (shouldSaveReading && !isInitialLessonBootstrap && activeStudentUser && currentLessonId) {
    const pdfPanel = document.getElementById("tab-panel-pdf");
    const isPdfActive = Boolean(pdfPanel && pdfPanel.classList.contains("active"));
    scheduleSaveLastReadingState(currentLessonId, targetPage, isPdfActive, key);
  }

  if (activePdfSource !== key || !isPdfSlidePanelVisible()) {
    return;
  }

  if (isPageRendering) {
    pendingRenderRequest = { sourceKey: key, pageNum: targetPage };
  } else {
    renderPdfPageForSource(targetPage, key);
  }
}

function isPdfSlidePanelVisible() {
  const pdfPanel = document.getElementById("tab-panel-pdf");
  return (
    (currentActiveViewId === "view-materials" && Boolean(pdfPanel && pdfPanel.classList.contains("active"))) ||
    Boolean(document.fullscreenElement)
  );
}

async function loadAndRenderPdfSource(sourceKey, lessonObj, overridePage, shouldSaveReading) {
  const key = normalizePdfSource(sourceKey);
  const entry = getPdfCacheEntry(key);
  const lesson = lessonObj || LESSONS_DATA[currentLessonId] || {};

  const configuredUrl = key === "book"
    ? normalizeRelativeAssetPath(lesson.bookPdfPath || DEFAULT_BOOK_PDF_PATH)
    : normalizeRelativeAssetPath(lesson.slidePdfPath || DEFAULT_SLIDE_PDF_PATH);

  if (entry.url !== configuredUrl) {
    entry.url = configuredUrl;
    entry.doc = null;
    entry.promise = null;
    entry.fallback = false;
  }

  const defaultStart = key === "book"
    ? getLessonBookRange(lesson).start
    : getLessonSlideRange(lesson).start;
  const desiredPage = Math.max(1, Number(overridePage) || defaultStart);
  entry.currentPage = Math.min(entry.totalPages, desiredPage);

  if (activePdfSource === key) {
    syncPdfViewerChrome(key, lesson);
    syncSlideToolbarUI();
  }

  const cacheBadgeEl = document.getElementById("pdf-cache-status-badge");
  const loadingEl = document.getElementById("pdf-loading-indicator");

  if (entry.doc || entry.fallback) {
    entry.currentPage = Math.max(1, Math.min(entry.totalPages, desiredPage));
    if (activePdfSource === key) {
      if (cacheBadgeEl) {
        cacheBadgeEl.textContent = entry.fallback
          ? "Chế độ xem tóm tắt trực quan"
          : (key === "book"
              ? ("⚡ Giáo trình sẵn sàng (" + entry.totalPages + " trang)")
              : ("⚡ Slide sẵn sàng (" + entry.totalPages + " trang)"));
      }
      updateActiveLessonMetaLabel();
      syncSlideToolbarUI();
      if (isPdfSlidePanelVisible()) {
        queueRenderSlidePage(entry.currentPage, shouldSaveReading, key);
      }
    }
    return;
  }

  if (activePdfSource === key) {
    if (loadingEl) loadingEl.classList.add("is-loading");
    if (cacheBadgeEl) {
      cacheBadgeEl.textContent = key === "book" ? "⏳ Đang nạp Giáo trình PDF..." : "⏳ Đang nạp Slide PDF...";
    }
  }

  if (!entry.promise) {
    entry.promise = (async function () {
      if (!window.pdfjsLib) throw new Error("PDF.js chưa sẵn sàng");
      const loadingTask = window.pdfjsLib.getDocument({
        url: entry.url,
        disableAutoFetch: true,
        disableStream: false
      });
      const pdfDoc = await loadingTask.promise;
      entry.doc = pdfDoc;
      entry.fallback = false;
      entry.totalPages = pdfDoc.numPages || (key === "book" ? DEFAULT_TOTAL_BOOK_PAGES : DEFAULT_TOTAL_SLIDE_PAGES);
      return pdfDoc;
    })();
  }

  try {
    await entry.promise;
    if (activePdfSource === key && cacheBadgeEl) {
      cacheBadgeEl.textContent = key === "book"
        ? ("✓ Đã tải " + entry.totalPages + " trang Giáo trình")
        : ("✓ Đã tải " + entry.totalPages + " trang Slide");
    }
  } catch (err) {
    console.error("[PDF Viewer Error] Không thể tải tài liệu PDF (" + key + "):", err);
    entry.doc = null;
    entry.fallback = true;
    entry.totalPages = key === "book" ? DEFAULT_TOTAL_BOOK_PAGES : DEFAULT_TOTAL_SLIDE_PAGES;
    if (activePdfSource === key && cacheBadgeEl) {
      cacheBadgeEl.textContent = "Chế độ xem tóm tắt trực quan";
    }
  } finally {
    entry.promise = null;
    if (activePdfSource === key && loadingEl) {
      loadingEl.classList.remove("is-loading");
    }
  }

  entry.currentPage = Math.max(1, Math.min(entry.totalPages, entry.currentPage));
  if (activePdfSource === key) {
    updateActiveLessonMetaLabel();
    syncSlideToolbarUI();
    if (isPdfSlidePanelVisible()) {
      queueRenderSlidePage(entry.currentPage, shouldSaveReading, key);
    }
  }
}

function selectLesson(lessonId, options) {
  const opts = options || {};
  const lessonKeys = getLessonKeys();
  if (!LESSONS_DATA[lessonId] && lessonKeys.length > 0) {
    lessonId = lessonKeys[0];
  }
  const lesson = LESSONS_DATA[lessonId];
  if (!lesson) return;
  currentLessonId = lessonId;

  const slideRange = getLessonSlideRange(lesson);
  const bookRange = getLessonBookRange(lesson);

  if (!opts.preserveSlidePage) {
    pdfCache.slide.currentPage = Math.min(pdfCache.slide.totalPages, slideRange.start);
    pdfCache.book.currentPage = Math.min(pdfCache.book.totalPages, bookRange.start);

    if (opts.targetSlidePage) {
      const targetSrc = normalizePdfSource(opts.targetPdfSource || activePdfSource);
      const targetEntry = getPdfCacheEntry(targetSrc);
      targetEntry.currentPage = Math.max(1, Math.min(targetEntry.totalPages, Number(opts.targetSlidePage) || 1));
    }
  }

  const badgeEl = document.getElementById("active-lesson-chapter-badge");
  if (badgeEl) badgeEl.textContent = lesson.badge || "Chuyên đề Triết học";

  updateActiveLessonMetaLabel();
  syncPdfViewerChrome(activePdfSource, lesson);
  syncSlideToolbarUI();
  syncHorizontalLessonToolbar(lessonId);
  renderSummaryReader(lessonId);

  if (isPdfSlidePanelVisible()) {
    const activeEntry = getPdfCacheEntry(activePdfSource);
    loadAndRenderPdfSource(activePdfSource, lesson, activeEntry.currentPage, false);
  }

  if (!opts.preserveSlidePage) {
    aiTutorState.activeContextId = lessonId;
    loadPersonalNoteForLesson(lessonId);
    loadAiChatForLesson(lessonId);
  }
  renderOverviewPathwayCards();
  renderRoadmapChapters();
  updateProgressCounters();
  updateAiTutorContextBadge();
  syncCompanionWorkspaceUI();
  renderCuPhiCompanionWidgets();
  if (!isInitialLessonBootstrap && currentActiveViewId === "view-materials") {
    updateCuPhiSpeechBubble("materials");
  }

  if (!opts.skipSaveReading && !isInitialLessonBootstrap && activeStudentUser) {
    const pdfPanel = document.getElementById("tab-panel-pdf");
    const isPdfActive = Boolean(pdfPanel && pdfPanel.classList.contains("active"));
    const activeEntry = getPdfCacheEntry(activePdfSource);
    scheduleSaveLastReadingState(lessonId, activeEntry.currentPage, isPdfActive, activePdfSource);
  }
}

async function handleToggleCompleteLesson() {
  if (!currentLessonId || !activeStudentUser) return;
  const lesson = LESSONS_DATA[currentLessonId];
  if (!lesson) return;

  if (completedLessons.has(currentLessonId)) {
    completedLessons.delete(currentLessonId);
  } else {
    completedLessons.add(currentLessonId);
  }

  selectLesson(currentLessonId, { preserveSlidePage: true, skipSaveReading: true });

  const targetChapterId = resolveLessonChapterId(currentLessonId, lesson);
  const lessonKeys = getLessonKeys();
  const chapterCompletedList = lessonKeys.filter(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === targetChapterId && completedLessons.has(k);
  });

  const chapMeta = CURRICULUM_CHAPTERS.find(function (c) { return c.chapterId === targetChapterId; });
  const chapTitle = chapMeta ? chapMeta.title : targetChapterId;

  const savedOk = await saveCompletedLessonsToFirestore(
    activeStudentUser.uid,
    targetChapterId,
    chapTitle,
    chapterCompletedList
  );

  if (savedOk) {
    studentProgressMap[targetChapterId] = Object.assign(
      {},
      studentProgressMap[targetChapterId] || {},
      {
        uid: activeStudentUser.uid,
        chapterId: targetChapterId,
        chapterTitle: chapTitle,
        completedLessons: chapterCompletedList
      }
    );
    renderLearningJourneyView();
    const isNowDone = completedLessons.has(currentLessonId);
    if (isNowDone) {
      await recordStudyActivityForStreak("lesson", 1);
      updateCuPhiSpeechBubble("correct", { forceShow: true });
    }
    showFriendlyBanner(
      isNowDone
        ? "✓ Đã đồng bộ tiến độ lên đám mây — Hoàn thành chuyên đề " + (lesson.title || "")
        : "✓ Đã cập nhật tiến độ học tập trên tài khoản của bạn.",
      isNowDone ? "success" : "info"
    );
    if (isNowDone) {
      await checkAndTriggerAutoChapterUnlock(targetChapterId);
    }
  }
}

function activateMaterialTab(targetModeOrPanelId, options) {
  const opts = options || {};
  const skipSave = Boolean(opts.skipSaveReading);

  let nextMode = "summary";
  if (targetModeOrPanelId === "slide" || targetModeOrPanelId === "book") {
    nextMode = targetModeOrPanelId;
  } else if (targetModeOrPanelId === "tab-panel-pdf") {
    nextMode = normalizePdfSource(opts.pdfSource || activePdfSource);
  }

  activeMaterialTabMode = nextMode;
  const targetPanelId = nextMode === "summary" ? "tab-panel-summary" : "tab-panel-pdf";

  document.querySelectorAll(".tab-trigger-btn").forEach(function (btn) {
    const btnMode = btn.getAttribute("data-material-mode");
    const isMatch = btnMode ? (btnMode === nextMode) : (btn.getAttribute("data-tab-target") === targetPanelId);
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-selected", isMatch ? "true" : "false");
  });

  document.querySelectorAll(".tab-panel").forEach(function (panel) {
    panel.classList.toggle("active", panel.id === targetPanelId);
  });

  const pdfPanel = document.getElementById("tab-panel-pdf");
  if (pdfPanel && nextMode !== "summary") {
    pdfPanel.setAttribute("aria-labelledby", nextMode === "book" ? "tab-btn-book" : "tab-btn-slide");
  }

  updateActiveLessonMetaLabel();
  updateAiTutorContextBadge();

  if (nextMode === "summary") {
    if (!skipSave && !isInitialLessonBootstrap && activeStudentUser && currentLessonId) {
      const currEntry = getPdfCacheEntry(activePdfSource);
      scheduleSaveLastReadingState(currentLessonId, currEntry.currentPage, false, activePdfSource);
    }
    return;
  }

  if (activePdfSource !== nextMode && activeRenderTask && typeof activeRenderTask.cancel === "function") {
    try { activeRenderTask.cancel(); } catch (e) {}
  }
  activePdfSource = nextMode;

  const lesson = LESSONS_DATA[currentLessonId] || {};
  const entry = getPdfCacheEntry(nextMode);
  const startForMode = nextMode === "book"
    ? getLessonBookRange(lesson).start
    : getLessonSlideRange(lesson).start;
  const targetPage = opts.preserveSourcePage
    ? entry.currentPage
    : (Number(opts.targetPage) || startForMode);

  syncPdfViewerChrome(nextMode, lesson);

  requestAnimationFrame(function () {
    loadAndRenderPdfSource(nextMode, lesson, targetPage, !skipSave);
  });
}

function updateProgressCounters() {
  sanitizeCompletedLessonsSet();
  const totalLessons = getLessonKeys().length;
  const doneLessons = completedLessons.size;
  const percentLessons = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0;

  const headerText = document.getElementById("header-progress-text");
  const sidebarCounter = document.getElementById("sidebar-completed-counter");
  const heroPercent = document.getElementById("hero-progress-percent");
  const heroBar = document.getElementById("hero-progress-bar");
  const overviewStatLessons = document.getElementById("overview-stat-lessons");

  if (headerText) headerText.textContent = "Tiến độ: " + doneLessons + "/" + totalLessons + " chuyên đề";
  if (sidebarCounter) sidebarCounter.textContent = doneLessons + "/" + totalLessons + " chuyên đề";
  if (heroPercent) heroPercent.textContent = percentLessons + "% (" + doneLessons + "/" + totalLessons + " bài)";
  if (heroBar) heroBar.style.width = percentLessons + "%";
  if (overviewStatLessons) overviewStatLessons.textContent = doneLessons + " / " + totalLessons;
  syncSettingsStudentCardUI();
  renderAchievementBadges();
}

/**
 * Bộ 6 Huy hiệu thành tích tự học (Tab 5: Hành trình tự học)
 * Tính trực tiếp từ dữ liệu thật: completedLessons, getEffectiveStudyStreakDays(), studentProgressMap, mock_exams
 */
function computeAchievementBadgesData() {
  const lessonKeys = getLessonKeys();
  const doneTotal = completedLessons.size;

  // 1. 🌱 Khởi hành (Hoàn thành chuyên đề đầu tiên)
  const startDone = Math.min(1, doneTotal);
  const badgeStartUnlocked = doneTotal >= 1;

  // 2. 🔥 Bền bỉ 7 ngày (Đạt chuỗi 7 ngày tự học liên tiếp — dùng chung đúng 1 hàm getEffectiveStudyStreakDays)
  const streakDays = getEffectiveStudyStreakDays();
  const streakClamped = Math.min(7, Math.max(0, streakDays));
  const badgeStreakUnlocked = streakDays >= 7;

  // 3. 🏛️ Chinh phục Chương 1 (Hoàn thành đủ 2 bài Chương 1)
  const ch1Keys = lessonKeys.filter(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === "chuong_1";
  });
  const ch1Target = ch1Keys.length > 0 ? ch1Keys.length : 2;
  const ch1Done = ch1Keys.length > 0
    ? ch1Keys.filter(function (k) { return completedLessons.has(k); }).length
    : Array.from(completedLessons).filter(function (k) { return String(k).indexOf("ch1") === 0; }).length;
  const badgeCh1Unlocked = ch1Done >= ch1Target;

  // 4. ⚖️ Tư duy Biện chứng (Hoàn thành đủ 3 bài Chương 2)
  const ch2Keys = lessonKeys.filter(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === "chuong_2";
  });
  const ch2Target = ch2Keys.length > 0 ? ch2Keys.length : 3;
  const ch2Done = ch2Keys.length > 0
    ? ch2Keys.filter(function (k) { return completedLessons.has(k); }).length
    : Array.from(completedLessons).filter(function (k) { return String(k).indexOf("ch2") === 0; }).length;
  const badgeCh2Unlocked = ch2Done >= ch2Target;

  // 5. ✍️ Cây bút Tự luận (Có ít nhất 1 bài tự luận AI đạt >= 8.0)
  let hasEssayAttempt = false;
  let bestEssayScore = 0;
  Object.keys(studentProgressMap || {}).forEach(function (chapId) {
    const docData = studentProgressMap[chapId];
    if (!docData || typeof docData !== "object") return;
    if (
      typeof docData.highestEssayScore === "number" ||
      typeof docData.lastEssayScore === "number" ||
      (Number(docData.essayAttempts) || 0) > 0
    ) {
      hasEssayAttempt = true;
      bestEssayScore = Math.max(
        bestEssayScore,
        Number(docData.highestEssayScore) || 0,
        Number(docData.lastEssayScore) || 0
      );
    }
  });
  const badgeEssayUnlocked = hasEssayAttempt && bestEssayScore >= 8.0;
  const essayPct = hasEssayAttempt ? Math.min(100, Math.round((Math.min(8.0, bestEssayScore) / 8.0) * 100)) : 0;

  // 6. 🎓 Sẵn sàng Kỳ thi (Hoàn thành ít nhất 1 đề Thi thử 45 phút đạt >= 7.0)
  const mockRecords = (Array.isArray(cachedMockExamHistoryRecords) && cachedMockExamHistoryRecords.length > 0)
    ? cachedMockExamHistoryRecords
    : (activeStudentUser ? readLocalMockExamHistory(activeStudentUser.uid) : []);
  const hasMockAttempt = mockRecords.length > 0;
  let bestMockScore = 0;
  mockRecords.forEach(function (rec) {
    if (rec && typeof rec === "object") {
      bestMockScore = Math.max(bestMockScore, Number(rec.score10) || 0);
    }
  });
  const badgeMockUnlocked = hasMockAttempt && bestMockScore >= 7.0;
  const mockPct = hasMockAttempt ? Math.min(100, Math.round((Math.min(7.0, bestMockScore) / 7.0) * 100)) : 0;

  return [
    {
      id: "khoi_hanh",
      icon: "🌱",
      title: "Khởi hành",
      desc: "Hoàn thành chuyên đề đầu tiên",
      unlocked: badgeStartUnlocked,
      pct: badgeStartUnlocked ? 100 : 0,
      progressLabel: startDone + " / 1 chuyên đề"
    },
    {
      id: "ben_bi_7_ngay",
      icon: "🔥",
      title: "Bền bỉ 7 ngày",
      desc: "Đạt chuỗi 7 ngày tự học liên tiếp",
      unlocked: badgeStreakUnlocked,
      pct: Math.min(100, Math.round((streakClamped / 7) * 100)),
      progressLabel: badgeStreakUnlocked
        ? ("Chuỗi " + streakDays + " ngày liên tiếp")
        : (streakClamped + " / 7 ngày liên tiếp")
    },
    {
      id: "chinh_phuc_ch1",
      icon: "🏛️",
      title: "Chinh phục Chương 1",
      desc: "Hoàn thành đủ 2 bài Chương 1",
      unlocked: badgeCh1Unlocked,
      pct: Math.min(100, Math.round((Math.min(ch1Target, ch1Done) / ch1Target) * 100)),
      progressLabel: Math.min(ch1Target, ch1Done) + " / " + ch1Target + " bài Chương 1"
    },
    {
      id: "tu_duy_bien_chung",
      icon: "⚖️",
      title: "Tư duy Biện chứng",
      desc: "Hoàn thành đủ 3 bài Chương 2",
      unlocked: badgeCh2Unlocked,
      pct: Math.min(100, Math.round((Math.min(ch2Target, ch2Done) / ch2Target) * 100)),
      progressLabel: Math.min(ch2Target, ch2Done) + " / " + ch2Target + " bài Chương 2"
    },
    {
      id: "cay_but_tu_luan",
      icon: "✍️",
      title: "Cây bút Tự luận",
      desc: "Có ít nhất 1 bài tự luận AI đạt ≥ 8.0",
      unlocked: badgeEssayUnlocked,
      pct: badgeEssayUnlocked ? 100 : essayPct,
      progressLabel: badgeEssayUnlocked
        ? ("Kỷ lục: " + bestEssayScore.toFixed(1) + " / 10 (≥ 8.0)")
        : (hasEssayAttempt ? ("Cao nhất: " + bestEssayScore.toFixed(1) + " / 8.0 điểm") : "Chưa có bài (Yêu cầu ≥ 8.0)")
    },
    {
      id: "san_sang_ky_thi",
      icon: "🎓",
      title: "Sẵn sàng Kỳ thi",
      desc: "Hoàn thành ít nhất 1 đề Thi thử 45 phút đạt ≥ 7.0",
      unlocked: badgeMockUnlocked,
      pct: badgeMockUnlocked ? 100 : mockPct,
      progressLabel: badgeMockUnlocked
        ? ("Kỷ lục: " + bestMockScore.toFixed(1) + " / 10 (≥ 7.0)")
        : (hasMockAttempt ? ("Cao nhất: " + bestMockScore.toFixed(1) + " / 7.0 điểm") : "0 / 1 đề đạt ≥ 7.0")
    }
  ];
}

function renderAchievementBadges() {
  const gridEl = document.getElementById("journey-badges-grid");
  const summaryPillEl = document.getElementById("journey-badges-summary-pill");
  if (!gridEl) return;

  const badges = computeAchievementBadgesData();
  const unlockedCount = badges.filter(function (b) { return b.unlocked; }).length;

  if (summaryPillEl) {
    summaryPillEl.textContent = "Đã đạt " + unlockedCount + " / " + badges.length + " huy hiệu";
  }

  gridEl.innerHTML = badges.map(function (b) {
    const stateClass = b.unlocked ? "is-unlocked" : "is-locked";
    const stateText = b.unlocked ? "✓ Đã đạt" : "Chưa đạt";
    const safePct = Math.max(0, Math.min(100, Number(b.pct) || 0));

    return (
      '<article class="achievement-badge-card ' + stateClass + '" role="listitem" data-badge-id="' + escapeHtml(b.id) + '">' +
        '<div class="achievement-badge-top">' +
          '<div class="achievement-badge-heading-group">' +
            '<span class="achievement-badge-icon" aria-hidden="true">' + b.icon + '</span>' +
            '<div>' +
              '<h4 class="achievement-badge-name">' + escapeHtml(b.title) + '</h4>' +
              '<p class="achievement-badge-desc">' + escapeHtml(b.desc) + '</p>' +
            '</div>' +
          '</div>' +
          '<span class="achievement-badge-state-pill ' + stateClass + '">' + stateText + '</span>' +
        '</div>' +
        '<div class="achievement-badge-progress">' +
          '<div class="achievement-badge-progress-meta">' +
            '<span>' + escapeHtml(b.progressLabel) + '</span>' +
            '<span>' + safePct + '%</span>' +
          '</div>' +
          '<div class="achievement-badge-bar-track" aria-hidden="true">' +
            '<div class="achievement-badge-bar-fill" style="width:' + safePct + '%;"></div>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }).join("");
}

/**
 * Tab 5 ("Hành trình tự học") & Thẻ thống kê Tab 1 — Giao diện sạch, thân thiện, không lộ biến kỹ thuật
 */
function renderLearningJourneyView() {
  const gridEl = document.getElementById("learning-journey-cards-grid");
  const gpaEl = document.getElementById("journey-overall-gpa");
  const compEl = document.getElementById("journey-completed-chapters");
  const attEl = document.getElementById("journey-total-attempts");

  const overviewGpaEl = document.getElementById("overview-stat-gpa");
  const overviewAttemptsEl = document.getElementById("overview-stat-attempts");
  const overviewLessonsEl = document.getElementById("overview-stat-lessons");

  let scoreSum = 0;
  let scoredChapters = 0;
  let passedChapters = 0;
  let totalAttempts = 0;

  const cardsHtml = CURRICULUM_CHAPTERS.map(function (chap) {
    const docData = studentProgressMap[chap.chapterId] || null;
    const hasMcqScore = Boolean(docData && typeof docData.lastScore === "number");
    const hasEssayScore = Boolean(docData && typeof docData.lastEssayScore === "number");

    if (hasMcqScore || hasEssayScore) {
      const bestMcq = hasMcqScore ? Number(docData.highestScore || docData.lastScore || 0) : 0;
      const lastMcq = hasMcqScore ? Number(docData.lastScore || 0) : 0;
      const mcqAttempts = hasMcqScore ? Math.max(1, Number(docData.attempts || 1)) : 0;
      const acc = hasMcqScore ? Number(docData.accuracyPercent || 0) : 0;
      const corr = hasMcqScore ? Number(docData.correctCount || 0) : 0;
      const tot = hasMcqScore ? Number(docData.totalQuestions || 1) : 1;

      const lastEssay = hasEssayScore ? Number(docData.lastEssayScore || 0) : 0;
      const bestEssay = hasEssayScore ? Number(docData.highestEssayScore || docData.lastEssayScore || 0) : 0;
      const essayAtt = hasEssayScore ? Math.max(1, Number(docData.essayAttempts || 1)) : 0;

      const representativeBest = hasMcqScore ? bestMcq : bestEssay;
      const combinedAttempts = mcqAttempts + essayAtt;
      const progressPct = hasMcqScore ? Math.min(100, acc) : Math.min(100, Math.round(bestEssay * 10));

      scoreSum += representativeBest;
      scoredChapters += 1;
      totalAttempts += combinedAttempts;
      if ((docData && docData.isPassed) || acc >= 50 || (!hasMcqScore && bestEssay >= 5)) {
        passedChapters += 1;
      }

      const essayMetricHtml = hasEssayScore
        ? (
            '<div class="journey-metric-item">' +
              '<span class="metric-label">Điểm Tự luận AI</span>' +
              '<strong class="metric-val">' + lastEssay.toFixed(1) + " / 10 (Kỷ lục: " + bestEssay.toFixed(1) + ')</strong>' +
            '</div>'
          )
        : "";

      const mcqMetricsHtml = hasMcqScore
        ? (
            '<div class="journey-metric-item">' +
              '<span class="metric-label">Điểm kỷ lục TN</span>' +
              '<strong class="metric-val highlight-score">' + bestMcq.toFixed(1) + ' / 10</strong>' +
            '</div>' +
            '<div class="journey-metric-item">' +
              '<span class="metric-label">Điểm gần nhất TN</span>' +
              '<strong class="metric-val">' + lastMcq.toFixed(1) + ' / 10 (' + corr + "/" + tot + ' câu)</strong>' +
            '</div>'
          )
        : "";

      return (
        '<article class="journey-chapter-card is-completed">' +
          '<div class="journey-card-top" style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span class="academic-badge">' + chap.chapterNumber + '</span>' +
            '<span class="journey-status-tag status-done">✓ Đã lưu kết quả</span>' +
          '</div>' +
          '<h3 class="journey-chapter-title">' + chap.title + '</h3>' +
          '<div class="journey-metrics-row">' +
            mcqMetricsHtml +
            essayMetricHtml +
            '<div class="journey-metric-item">' +
              '<span class="metric-label">Số lượt làm bài</span>' +
              '<strong class="metric-val">' + combinedAttempts + ' lần</strong>' +
            '</div>' +
          '</div>' +
          '<div class="progress-track">' +
            '<div class="progress-fill" style="width: ' + progressPct + '%;"></div>' +
          '</div>' +
          '<div class="journey-doc-path">✓ Đã đồng bộ tiến độ lên đám mây</div>' +
        '</article>'
      );
    }

    return (
      '<article class="journey-chapter-card">' +
        '<div class="journey-card-top" style="display:flex;justify-content:space-between;align-items:center;">' +
          '<span class="academic-badge">' + chap.chapterNumber + '</span>' +
          '<span class="journey-status-tag">Chưa có dữ liệu điểm</span>' +
        '</div>' +
        '<h3 class="journey-chapter-title">' + chap.title + '</h3>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);">Hãy làm bài tại mục Phòng luyện tập, kết quả của bạn sẽ được lưu tự động ngay khi bạn ấn "Kiểm tra".</p>' +
        '<div class="journey-doc-path">Dữ liệu học tập được lưu tự động trên tài khoản của bạn</div>' +
      '</article>'
    );
  }).join("");

  if (gridEl) gridEl.innerHTML = cardsHtml;

  const gpa = scoredChapters > 0 ? (scoreSum / scoredChapters).toFixed(1) : "0.0";
  if (gpaEl) gpaEl.textContent = gpa + " / 10";
  if (compEl) compEl.textContent = passedChapters + " / " + CURRICULUM_CHAPTERS.length + " chương";
  if (attEl) attEl.textContent = totalAttempts + " lượt làm bài";

  const totalLessons = getLessonKeys().length;
  if (overviewGpaEl) overviewGpaEl.textContent = gpa;
  if (overviewAttemptsEl) overviewAttemptsEl.textContent = totalAttempts + " bài";
  if (overviewLessonsEl) overviewLessonsEl.textContent = completedLessons.size + " / " + totalLessons;
  renderAchievementBadges();
}

/* ============================================================================
   PHÒNG LUYỆN TẬP (TRẮC NGHIỆM TỰ ĐỘNG LƯU ĐIỂM + TỰ LUẬN GEMINI AI)
   ============================================================================ */

function extractChapterIdAutomatically(questionObj) {
  if (questionObj && questionObj.chapterId) return questionObj.chapterId;
  const params = new URLSearchParams(window.location.search);
  if (params.get("chapter")) return params.get("chapter");
  if (questionObj && questionObj.id) {
    if (questionObj.id.indexOf("ch1") !== -1) return "chuong_1";
    if (questionObj.id.indexOf("ch3") !== -1) return "chuong_3";
  }
  if (questionObj && questionObj.chapter) {
    if (questionObj.chapter.indexOf("Chương 1") !== -1) return "chuong_1";
    if (questionObj.chapter.indexOf("Chương 3") !== -1) return "chuong_3";
  }
  return "chuong_2";
}

function updateQuizFilterButtonsCount() {
  const allCount = ALL_QUIZ_QUESTIONS.length;
  const validQuestionIds = new Set(ALL_QUIZ_QUESTIONS.map(function (q) { return q.id; }));
  const activeMistakesCount = Array.from(mistakeQuestionIds).filter(function (id) {
    return validQuestionIds.size === 0 || validQuestionIds.has(id);
  }).length;

  document.querySelectorAll(".quiz-filter-chap-btn").forEach(function (btn) {
    const chap = btn.getAttribute("data-filter-chapter");
    if (chap === "all") {
      btn.textContent = "Tất cả (" + allCount + " câu)";
    } else if (chap === "mistakes") {
      btn.textContent = "❌ Câu hay làm sai (" + activeMistakesCount + " câu)";
    } else {
      const count = ALL_QUIZ_QUESTIONS.filter(function (q) {
        return extractChapterIdAutomatically(q) === chap;
      }).length;
      const chapNum = chap.replace("chuong_", "");
      btn.textContent = "Chương " + chapNum + " (" + count + " câu)";
    }
  });

  const aiQuizDrillBtn = document.getElementById("ai-generate-quiz-drill-btn");
  if (aiQuizDrillBtn) {
    aiQuizDrillBtn.title = activeMistakesCount > 0
      ? ("Sinh 5 câu biến thể mới nhắm vào " + activeMistakesCount + " câu bạn hay làm sai")
      : "Sinh 5 câu hỏi tình huống biến thể để luyện tư duy biện chứng";
  }
}

function resolveQuestionTargetLessonId(questionObj) {
  if (questionObj && questionObj.lessonId && LESSONS_DATA[questionObj.lessonId]) {
    return questionObj.lessonId;
  }
  const chapId = extractChapterIdAutomatically(questionObj);
  const pool = normalizeSearchText(
    ((questionObj && questionObj.topic) || "") + " " + ((questionObj && questionObj.question) || "")
  );

  if (chapId === "chuong_1") {
    if (
      pool.indexOf("mac") !== -1 ||
      pool.indexOf("lenin") !== -1 ||
      pool.indexOf("tien de") !== -1 ||
      pool.indexOf("chuc nang") !== -1
    ) {
      return LESSONS_DATA["ch1-bai2"] ? "ch1-bai2" : (getLessonKeys()[0] || "");
    }
    return LESSONS_DATA["ch1-bai1"] ? "ch1-bai1" : (getLessonKeys()[0] || "");
  }

  if (chapId === "chuong_2") {
    if (
      pool.indexOf("thuc tien") !== -1 ||
      pool.indexOf("chan ly") !== -1 ||
      pool.indexOf("truc quan") !== -1 ||
      pool.indexOf("nhan thuc") !== -1
    ) {
      return LESSONS_DATA["ch2-bai3"] ? "ch2-bai3" : "ch2-bai1";
    }
    if (
      pool.indexOf("nguyen ly") !== -1 ||
      pool.indexOf("quy luat") !== -1 ||
      pool.indexOf("luong") !== -1 ||
      pool.indexOf("mau thuan") !== -1 ||
      pool.indexOf("phu dinh") !== -1 ||
      pool.indexOf("pham tru") !== -1 ||
      pool.indexOf("cai chung") !== -1 ||
      pool.indexOf("nguyen nhan") !== -1 ||
      pool.indexOf("tat nhien") !== -1 ||
      pool.indexOf("noi dung") !== -1 ||
      pool.indexOf("ban chat") !== -1 ||
      pool.indexOf("kha nang") !== -1
    ) {
      return LESSONS_DATA["ch2-bai2"] ? "ch2-bai2" : "ch2-bai1";
    }
    return LESSONS_DATA["ch2-bai1"] ? "ch2-bai1" : (getLessonKeys()[0] || "");
  }

  if (pool.indexOf("con nguoi") !== -1 || pool.indexOf("quan chung") !== -1 || pool.indexOf("lanh tu") !== -1) {
    return LESSONS_DATA["ch3-bai5"] ? "ch3-bai5" : "ch3-bai1";
  }
  if (pool.indexOf("ton tai xa hoi") !== -1 || pool.indexOf("y thuc xa hoi") !== -1) {
    return LESSONS_DATA["ch3-bai4"] ? "ch3-bai4" : "ch3-bai1";
  }
  if (pool.indexOf("nha nuoc") !== -1 || pool.indexOf("cach mang xa hoi") !== -1) {
    return LESSONS_DATA["ch3-bai3"] ? "ch3-bai3" : "ch3-bai1";
  }
  if (pool.indexOf("giai cap") !== -1 || pool.indexOf("dan toc") !== -1 || pool.indexOf("thi toc") !== -1) {
    return LESSONS_DATA["ch3-bai2"] ? "ch3-bai2" : "ch3-bai1";
  }
  return LESSONS_DATA["ch3-bai1"] ? "ch3-bai1" : (getLessonKeys()[0] || "");
}

function openRelatedLessonById(targetLessonId) {
  const keys = getLessonKeys();
  const safeId = LESSONS_DATA[targetLessonId] ? targetLessonId : (keys[0] || "");
  if (!safeId) return;

  attemptOpenLesson(safeId, {
    switchView: true,
    skipSlideRender: true,
    selectOptions: { skipSaveReading: false },
    onAfterOpen: function () {
      activateMaterialTab("summary", { skipSaveReading: false });
      const lesson = LESSONS_DATA[safeId] || {};
      showFriendlyBanner(
        "📖 Đã mở lý thuyết: " + (lesson.badge ? lesson.badge + " — " : "") + (lesson.title || safeId),
        "info",
        3500
      );
    }
  });
}

function getExplainMistakeCacheKey(questionId, chosenAnswerKey) {
  return questionId + "__" + (chosenAnswerKey || "NONE") + "__" + activeStudentMajor;
}

async function handleExplainMistakeWithAI(questionId, chosenAnswerKey, boxElementId, triggerBtn) {
  const questionObj = ALL_QUIZ_QUESTIONS.find(function (q) { return q.id === questionId; });
  const boxEl = document.getElementById(boxElementId);
  if (!questionObj || !boxEl) return;

  const cacheKey = getExplainMistakeCacheKey(questionId, chosenAnswerKey);
  if (aiMistakeExplanationsCache[cacheKey]) {
    boxEl.innerHTML = aiMistakeExplanationsCache[cacheKey];
    boxEl.classList.add("is-visible");
    return;
  }

  const originalBtnLabel = triggerBtn ? triggerBtn.textContent : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "⏳ AI đang bóc tách lỗi sai...";
  }

  boxEl.classList.add("is-visible");
  boxEl.innerHTML = "<em>⏳ Trợ giảng AI đang phân tích điểm dễ nhầm lẫn và phương pháp luận cho câu hỏi này...</em>";

  try {
    const data = await callServerlessAiEndpoint({
      mode: "explain_mistake",
      questionId: questionId,
      chosenAnswer: chosenAnswerKey || "",
      studentMajor: activeStudentMajor
    });

    const renderedHtml =
      '<div style="font-weight:800;color:var(--color-primary);margin-bottom:0.35rem;">✨ Phân tích chuyên sâu từ Trợ giảng AI:</div>' +
      formatAiSafeRichHtml(data.explanation || "");

    aiMistakeExplanationsCache[cacheKey] = renderedHtml;
    boxEl.innerHTML = renderedHtml;
  } catch (err) {
    console.error("[Explain Mistake AI Error]", err);
    boxEl.innerHTML =
      '<div style="color:var(--color-danger);font-weight:600;">⚠ ' +
      escapeHtml(err && err.message ? err.message : FRIENDLY_AI_CLIENT_ERROR_MSG) +
      '</div>';
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalBtnLabel || "✨ AI bóc tách lỗi sai & phương pháp luận";
    }
  }
}

function buildQuestionCardMarkup(questionObj, index) {
  const qId = questionObj.id || ("q_auto_" + index);
  const currentSelected = quizAppState.selectedAnswers[qId] || null;
  const checkedInfo = quizAppState.checkedResults[qId] || null;
  const isChecked = Boolean(checkedInfo);

  let cardStateClass = "";
  if (isChecked) {
    cardStateClass = checkedInfo.isCorrect ? " is-checked-correct" : " is-checked-wrong";
  }

  const optionsList = Array.isArray(questionObj.options) ? questionObj.options : [];
  const optionsHtml = optionsList.map(function (opt) {
    let optionStateClass = "";
    if (isChecked) {
      if (opt.key === questionObj.correctAnswer) {
        optionStateClass = " is-correct";
      } else if (opt.key === checkedInfo.chosen && !checkedInfo.isCorrect) {
        optionStateClass = " is-wrong";
      }
    } else if (currentSelected === opt.key) {
      optionStateClass = " is-selected";
    }

    return (
      '<button type="button" class="quiz-option-btn' + optionStateClass + '"' +
      ' data-quiz-action="select-option"' +
      ' data-question-id="' + escapeHtml(qId) + '"' +
      ' data-option-key="' + escapeHtml(opt.key) + '"' +
      (isChecked ? " disabled" : "") + '>' +
        '<span class="quiz-option-key">' + escapeHtml(opt.key) + '</span>' +
        '<span class="quiz-option-content">' + escapeHtml(opt.text) + '</span>' +
      '</button>'
    );
  }).join("");

  let feedbackBadgeHtml = userSettings.instantQuizCheck
    ? (currentSelected
        ? '<span class="quiz-feedback-status" id="feedback-status-' + escapeHtml(qId) + '">Đã chọn phương án ' + escapeHtml(currentSelected) + ' — Ấn "Kiểm tra" hoặc chạm phương án để chấm ngay</span>'
        : '<span class="quiz-feedback-status" id="feedback-status-' + escapeHtml(qId) + '">⚡ Chọn 1 phương án (A, B, C hoặc D) để chấm đúng/sai ngay</span>')
    : (currentSelected
        ? '<span class="quiz-feedback-status" id="feedback-status-' + escapeHtml(qId) + '">Đã chọn phương án ' + escapeHtml(currentSelected) + ' — Ấn "Kiểm tra" để chấm điểm</span>'
        : '<span class="quiz-feedback-status" id="feedback-status-' + escapeHtml(qId) + '">Chọn 1 phương án và ấn "Kiểm tra"</span>');
  if (isChecked) {
    feedbackBadgeHtml = checkedInfo.isCorrect
      ? '<span class="quiz-feedback-status status-correct" id="feedback-status-' + escapeHtml(qId) + '">✓ Chính xác! Kết quả đã được lưu tự động vào tài khoản của bạn.</span>'
      : '<span class="quiz-feedback-status status-wrong" id="feedback-status-' + escapeHtml(qId) + '">✕ Chưa chính xác (Bạn chọn ' + escapeHtml(checkedInfo.chosen || "") + ', đáp án đúng là ' + escapeHtml(questionObj.correctAnswer || "") + ').</span>';
  }

  const breakdownItemsHtml = optionsList.map(function (opt) {
    const isOptCorrect = opt.key === questionObj.correctAnswer;
    const itemClass = isOptCorrect ? "explain-correct" : "explain-wrong";
    const reasonText = (questionObj.optionExplanations && questionObj.optionExplanations[opt.key]) ? questionObj.optionExplanations[opt.key] : "";
    if (!reasonText) return "";
    return '<div class="explanation-option-item ' + itemClass + '"><strong>Phương án ' + escapeHtml(opt.key) + ':</strong> ' + escapeHtml(reasonText) + '</div>';
  }).join("");

  const relatedLessonId = resolveQuestionTargetLessonId(questionObj);
  const aiExplainBoxId = "ai-explain-single-" + qId;
  const cachedExplainKey = getExplainMistakeCacheKey(qId, checkedInfo && checkedInfo.chosen);
  const cachedExplainHtml = aiMistakeExplanationsCache[cachedExplainKey] || "";

  const contextActionsHtml = isChecked
    ? (
        '<div class="quiz-context-actions">' +
          (!checkedInfo.isCorrect
            ? '<button type="button" class="btn-ai-explain-mistake" data-quiz-action="explain-mistake-ai" data-question-id="' + escapeHtml(qId) + '" data-chosen-key="' + escapeHtml(checkedInfo.chosen || "") + '">✨ AI bóc tách lỗi sai &amp; phương pháp luận</button>'
            : '') +
          '<button type="button" class="btn-open-lesson-ref" data-quiz-action="open-related-lesson" data-lesson-id="' + escapeHtml(relatedLessonId) + '">📖 Mở lý thuyết chuyên đề này</button>' +
        '</div>' +
        '<div class="ai-mistake-explain-box' + (cachedExplainHtml ? " is-visible" : "") + '" id="' + escapeHtml(aiExplainBoxId) + '">' + cachedExplainHtml + '</div>'
      )
    : "";

  return (
    '<article class="quiz-card' + cardStateClass + '" id="quiz-card-' + escapeHtml(qId) + '">' +
      '<div class="quiz-card-meta">' +
        '<span class="quiz-question-number">Câu ' + String(index + 1).padStart(2, "0") + " • " + escapeHtml(questionObj.chapter || "Triết học Mác - Lênin") + '</span>' +
        '<span class="quiz-topic-tag">' + escapeHtml(questionObj.topic || "Lý thuyết trọng tâm") + (questionObj.difficulty ? (" (" + escapeHtml(questionObj.difficulty) + ")") : "") + '</span>' +
      '</div>' +
      '<h3 class="quiz-question-title">' + escapeHtml(questionObj.question || "") + '</h3>' +
      '<div class="quiz-options-grid" role="radiogroup">' + optionsHtml + '</div>' +
      '<div class="quiz-action-bar">' +
        feedbackBadgeHtml +
        '<div>' +
          (isChecked
            ? '<button type="button" class="btn btn-secondary btn-sm" data-quiz-action="retry-question" data-question-id="' + escapeHtml(qId) + '">Làm lại câu này</button>'
            : ((userSettings.instantQuizCheck && !currentSelected)
                ? '<span class="quiz-instant-mode-pill">⚡ Chấm ngay khi chọn</span>'
                : '<button type="button" class="btn btn-primary btn-sm" data-quiz-action="check-answer" data-question-id="' + escapeHtml(qId) + '">Kiểm tra</button>')
          ) +
        '</div>' +
      '</div>' +
      '<div class="quiz-explanation-panel' + (isChecked ? " is-visible" : "") + '" id="explanation-panel-' + escapeHtml(qId) + '">' +
        '<div class="explanation-header"><span>Giải thích học thuật &amp; Phân tích Đúng / Sai</span></div>' +
        '<p class="explanation-general-text">' + escapeHtml(questionObj.generalExplanation || questionObj.explanation || "") + '</p>' +
        '<div class="explanation-breakdown-list">' + breakdownItemsHtml + '</div>' +
        contextActionsHtml +
      '</div>' +
    '</article>'
  );
}

function updateQuizScoreboard() {
  const activeQuestions = Array.isArray(quizAppState.questions) ? quizAppState.questions : [];
  const totalCount = activeQuestions.length;
  const answeredCount = activeQuestions.filter(function (q) {
    return Boolean(quizAppState.checkedResults[q.id]);
  }).length;
  const correctCount = activeQuestions.filter(function (q) {
    return quizAppState.checkedResults[q.id] && quizAppState.checkedResults[q.id].isCorrect;
  }).length;

  const totalEl = document.getElementById("quiz-stat-total");
  const answeredEl = document.getElementById("quiz-stat-answered");
  const correctEl = document.getElementById("quiz-stat-correct");

  if (totalEl) totalEl.textContent = totalCount + " câu";
  if (answeredEl) answeredEl.textContent = answeredCount + "/" + totalCount + " câu";
  if (correctEl) correctEl.textContent = correctCount + "/" + totalCount + " đúng";
}

function renderQuizView() {
  const container = document.getElementById("quiz-questions-container");
  if (!container) return;

  const activeQuestions = Array.isArray(quizAppState.questions) ? quizAppState.questions : [];
  if (activeQuestions.length === 0) {
    const isMistakeMode = currentQuizChapterFilter === "mistakes";
    container.innerHTML =
      '<div class="quiz-empty-state-card">' +
        '<div class="quiz-empty-state-icon" aria-hidden="true">' + (isMistakeMode ? "🎉" : "📝") + '</div>' +
        '<h3 style="font-size:1.05rem;font-weight:700;color:var(--text-main);margin-bottom:0.35rem;">' +
          (isMistakeMode
            ? "Tuyệt vời! Bạn không còn câu nào trong danh sách Câu hay làm sai"
            : "Chuyên đề/Chương này đang được cập nhật ngân hàng câu hỏi") +
        '</h3>' +
        '<p style="font-size:0.88rem;max-width:540px;margin:0 auto 1rem;">' +
          'Bạn có thể chọn chương khác hoặc chuyển sang tab <strong>2. Luyện tập tự luận</strong> để ôn tập 66 câu tự luận.' +
        '</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="empty-quiz-show-all-btn">' +
          'Xem tất cả câu hỏi hiện có' +
        '</button>' +
      '</div>';

    const showAllBtn = document.getElementById("empty-quiz-show-all-btn");
    if (showAllBtn) {
      showAllBtn.addEventListener("click", function () {
        applyQuizChapterFilter("all");
      });
    }
    updateQuizScoreboard();
    return;
  }

  container.innerHTML = activeQuestions.map(function (q, idx) {
    return buildQuestionCardMarkup(q, idx);
  }).join("");
  updateQuizScoreboard();
}

function applyQuizChapterFilter(chapFilter) {
  currentQuizChapterFilter = chapFilter || "all";
  document.querySelectorAll(".quiz-filter-chap-btn").forEach(function (b) {
    const attr = b.getAttribute("data-filter-chapter");
    const isMatch = attr === currentQuizChapterFilter;
    if (attr === "mistakes") {
      b.className = "btn btn-sm quiz-filter-chap-btn btn-mistakes-filter" + (isMatch ? " is-active-mistakes" : "");
    } else {
      b.className = isMatch ? "btn btn-primary btn-sm quiz-filter-chap-btn" : "btn btn-secondary btn-sm quiz-filter-chap-btn";
    }
  });

  if (currentQuizChapterFilter === "all") {
    quizAppState.questions = ALL_QUIZ_QUESTIONS.slice();
  } else if (currentQuizChapterFilter === "mistakes") {
    quizAppState.questions = ALL_QUIZ_QUESTIONS.filter(function (q) {
      return mistakeQuestionIds.has(q.id);
    });
  } else {
    quizAppState.questions = ALL_QUIZ_QUESTIONS.filter(function (q) {
      return extractChapterIdAutomatically(q) === currentQuizChapterFilter;
    });
  }
  renderQuizView();
}

function getQuizSessionStorageKey(uid) {
  return "triet_hoc_quiz_session_" + (uid || "guest");
}

function loadQuizSessionForUser(uid) {
  quizAppState.selectedAnswers = {};
  quizAppState.checkedResults = {};
  quizAppState.countedAttemptChapters = {};
  if (!uid) return;

  try {
    const raw = localStorage.getItem(getQuizSessionStorageKey(uid));
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (parsed.selectedAnswers && typeof parsed.selectedAnswers === "object") {
        quizAppState.selectedAnswers = parsed.selectedAnswers;
      }
      if (parsed.checkedResults && typeof parsed.checkedResults === "object") {
        quizAppState.checkedResults = parsed.checkedResults;
      }
      if (parsed.countedAttemptChapters && typeof parsed.countedAttemptChapters === "object") {
        quizAppState.countedAttemptChapters = parsed.countedAttemptChapters;
      }
    }
  } catch (err) {
    console.error("[Quiz Session] Không thể đọc phiên luyện tập từ localStorage:", err);
  }
}

function persistQuizSessionForUser() {
  if (!activeStudentUser || !activeStudentUser.uid) return;
  try {
    localStorage.setItem(
      getQuizSessionStorageKey(activeStudentUser.uid),
      JSON.stringify({
        selectedAnswers: quizAppState.selectedAnswers,
        checkedResults: quizAppState.checkedResults,
        countedAttemptChapters: quizAppState.countedAttemptChapters
      })
    );
  } catch (err) {
    console.error("[Quiz Session] Không thể lưu phiên luyện tập vào localStorage:", err);
  }
}

function rerenderSingleQuestionCard(qId) {
  const idx = quizAppState.questions.findIndex(function (q) { return q.id === qId; });
  const cardEl = document.getElementById("quiz-card-" + qId);
  if (idx === -1 || !cardEl) {
    renderQuizView();
    return;
  }
  cardEl.classList.remove("is-checked-wrong", "is-checked-correct");
  const wrapper = document.createElement("div");
  wrapper.innerHTML = buildQuestionCardMarkup(quizAppState.questions[idx], idx);
  const replacementCard = wrapper.firstElementChild;
  if (replacementCard) {
    cardEl.replaceWith(replacementCard);
  }
  updateQuizScoreboard();
}

async function handleCheckAnswer(questionId) {
  const chosenOption = quizAppState.selectedAnswers[questionId];
  if (!chosenOption) {
    const statusEl = document.getElementById("feedback-status-" + questionId);
    if (statusEl) {
      statusEl.className = "quiz-feedback-status status-warning";
      statusEl.textContent = "⚠ Vui lòng chọn một phương án (A, B, C hoặc D) trước khi ấn Kiểm tra!";
    }
    return;
  }

  const questionObj =
    ALL_QUIZ_QUESTIONS.find(function (q) { return q.id === questionId; }) ||
    quizAppState.questions.find(function (q) { return q.id === questionId; });
  if (!questionObj) return;

  const isAnswerCorrect = (chosenOption === questionObj.correctAnswer);
  playStudySfx(isAnswerCorrect ? "correct" : "wrong");
  quizAppState.checkedResults[questionId] = {
    isCorrect: isAnswerCorrect,
    chosen: chosenOption
  };

  const targetChapterId = extractChapterIdAutomatically(questionObj);
  const shouldIncrementAttempt = !Boolean(quizAppState.countedAttemptChapters[targetChapterId]);
  quizAppState.countedAttemptChapters[targetChapterId] = true;
  persistQuizSessionForUser();

  // Cập nhật ngay lập tức viền thẻ và trạng thái Đúng/Sai trên DOM trước khi đồng bộ Firestore
  const currentCardEl = document.getElementById("quiz-card-" + questionId);
  if (currentCardEl) {
    currentCardEl.classList.remove("is-checked-wrong", "is-checked-correct");
    currentCardEl.classList.add(isAnswerCorrect ? "is-checked-correct" : "is-checked-wrong");
  }
  rerenderSingleQuestionCard(questionId);

  // Tính năng 3: Tự động ghi nhận lỗi sai hoặc gỡ bỏ khi trả lời đúng 100%
  if (!isAnswerCorrect) {
    await recordMistakeQuestionIds([questionId]);
    updateCuPhiSpeechBubble("wrong", { forceShow: true });
  } else {
    updateCuPhiSpeechBubble("correct", { forceShow: true });
    if (mistakeQuestionIds.has(questionId)) {
      await removeMistakeQuestionId(questionId);
      showFriendlyBanner("✓ Đã nắm vững câu hỏi này và gỡ khỏi danh sách ôn lại!", "success");
    }
  }

  if (!activeStudentUser) return;

  const chapterQuestions = ALL_QUIZ_QUESTIONS.filter(function (q) {
    return extractChapterIdAutomatically(q) === targetChapterId;
  });
  const totalInChapter = chapterQuestions.length || 1;
  const correctInChapter = chapterQuestions.filter(function (q) {
    return quizAppState.checkedResults[q.id] && quizAppState.checkedResults[q.id].isCorrect;
  }).length;

  const savedProgress = await saveQuizProgressToFirestore(activeStudentUser.uid, targetChapterId, {
    correctCount: correctInChapter,
    totalQuestions: totalInChapter,
    chapterTitle: questionObj.chapterTitle || questionObj.chapter || targetChapterId,
    incrementAttempt: shouldIncrementAttempt
  });

  if (savedProgress) {
    studentProgressMap[targetChapterId] = Object.assign(
      {},
      studentProgressMap[targetChapterId] || {},
      savedProgress
    );
  }
  renderLearningJourneyView();
  await recordStudyActivityForStreak("quiz", 1);
  await checkAndTriggerAutoChapterUnlock(targetChapterId);
}

/* ============================================================================
   TAB 2 PHÒNG LUYỆN TẬP: NGÂN HÀNG 66 CÂU TỰ LUẬN, ĐÁP ÁN CHUẨN & GEMINI AI / RUBRIC
   ============================================================================ */

function mapEssayChapterToFirestoreId(rawChap) {
  const c = String(rawChap || "").toLowerCase().trim();
  if (c === "ch1" || c === "chuong_1") return "chuong_1";
  if (c === "ch2" || c === "chuong_2") return "chuong_2";
  if (c === "ch3" || c === "chuong_3") return "chuong_3";
  return "chuong_1";
}

function normalizeEssayShortChap(rawChap) {
  const c = String(rawChap || "").toLowerCase().trim();
  if (c === "ch1" || c === "chuong_1") return "ch1";
  if (c === "ch2" || c === "chuong_2") return "ch2";
  if (c === "ch3" || c === "chuong_3") return "ch3";
  return "ch1";
}

function getEssayChapterShortLabel(rawChap) {
  const shortKey = normalizeEssayShortChap(rawChap);
  if (shortKey === "ch1") return "Chương 1";
  if (shortKey === "ch2") return "Chương 2";
  return "Chương 3";
}

function getEssayChapterFullTitle(rawChap) {
  const fsChapId = mapEssayChapterToFirestoreId(rawChap);
  const meta = CURRICULUM_CHAPTERS.find(function (item) {
    return item.chapterId === fsChapId;
  });
  return meta ? (meta.chapterNumber + ": " + meta.title) : getEssayChapterShortLabel(rawChap);
}

function getEssayDraftStorageKey(uid) {
  return "triet_hoc_essay_drafts_" + (uid || "guest");
}

function loadEssayDraftsForUser(uid) {
  essayDraftsByQuestion = {};
  essayResultsByQuestion = {};
  if (!uid) return;
  try {
    const raw = localStorage.getItem(getEssayDraftStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        essayDraftsByQuestion = parsed;
      }
    }
  } catch (e) {}
}

function persistEssayDraftsForUser() {
  if (!activeStudentUser || !activeStudentUser.uid) return;
  try {
    localStorage.setItem(
      getEssayDraftStorageKey(activeStudentUser.uid),
      JSON.stringify(essayDraftsByQuestion)
    );
  } catch (e) {}
}

function getActiveEssayQuestionObj() {
  if (ALL_ESSAY_QUESTIONS.length > 0) {
    const found = ALL_ESSAY_QUESTIONS.find(function (item) {
      return item.id === activeEssayQuestionId;
    });
    if (found) return found;
    if (essayFilteredList.length > 0) return essayFilteredList[0];
    return ALL_ESSAY_QUESTIONS[0];
  }
  return ESSAY_PROMPTS_DATA[0] || null;
}

function updateEssayFilterButtonsCount() {
  const totalCount = ALL_ESSAY_QUESTIONS.length;
  const ch1Count = ALL_ESSAY_QUESTIONS.filter(function (q) { return normalizeEssayShortChap(q.chapter) === "ch1"; }).length;
  const ch2Count = ALL_ESSAY_QUESTIONS.filter(function (q) { return normalizeEssayShortChap(q.chapter) === "ch2"; }).length;
  const ch3Count = ALL_ESSAY_QUESTIONS.filter(function (q) { return normalizeEssayShortChap(q.chapter) === "ch3"; }).length;

  const btnAll = document.getElementById("essay-chap-btn-all");
  const btnCh1 = document.getElementById("essay-chap-btn-ch1");
  const btnCh2 = document.getElementById("essay-chap-btn-ch2");
  const btnCh3 = document.getElementById("essay-chap-btn-ch3");
  const statTotalEl = document.getElementById("essay-stat-total");

  if (btnAll) btnAll.textContent = "Tất cả (" + totalCount + " câu)";
  if (btnCh1) btnCh1.textContent = "Chương 1 (" + ch1Count + " câu)";
  if (btnCh2) btnCh2.textContent = "Chương 2 (" + ch2Count + " câu)";
  if (btnCh3) btnCh3.textContent = "Chương 3 (" + ch3Count + " câu)";
  if (statTotalEl) statTotalEl.textContent = totalCount + " câu";
}

function matchesEssayQuery(item, trimmedQuery) {
  if (!trimmedQuery) return true;
  const qLower = trimmedQuery.toLowerCase();
  const qNorm = normalizeSearchText(trimmedQuery);

  // Kiểm tra truy vấn theo số câu: "15", "Câu 15", "cau 15", "tl-15"
  const numMatch = qNorm.match(/^(?:cau|tl)?[\s\-.:#]*0*([0-9]+)$/);
  if (numMatch) {
    const targetNum = parseInt(numMatch[1], 10);
    if (!isNaN(targetNum) && targetNum >= 1 && targetNum <= 66) {
      return Number(item.number) === targetNum;
    }
  }

  const numLabel = "câu " + item.number + " cau " + item.number + " " + (item.id || "");
  const kwStr = Array.isArray(item.keywords) ? item.keywords.join(" ") : "";
  const titlePool = (numLabel + " " + (item.question || "") + " " + kwStr).toLowerCase();
  const titleNorm = normalizeSearchText(titlePool);

  if (titlePool.indexOf(qLower) !== -1 || (qNorm && titleNorm.indexOf(qNorm) !== -1)) {
    return true;
  }

  const ansLower = String(item.sampleAnswer || "").toLowerCase();
  if (ansLower.indexOf(qLower) !== -1) {
    return true;
  }
  if (qNorm && qNorm.length >= 3) {
    const ansNorm = normalizeSearchText(item.sampleAnswer || "");
    return ansNorm.indexOf(qNorm) !== -1;
  }
  return false;
}

function formatSampleAnswerSafeHtml(rawSampleAnswer) {
  const lines = String(rawSampleAnswer || "").split(/\r?\n/);
  const htmlLines = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const safeLine = escapeHtml(trimmed);

    if (/^([0-9]+\.|[IVX]+\.)\s+/.test(trimmed)) {
      htmlLines.push('<p class="essay-sample-line is-heading">' + safeLine + '</p>');
    } else if (/^(\*|[a-zA-ZđĐ][.)])\s+/.test(trimmed)) {
      htmlLines.push('<p class="essay-sample-line is-subheading">' + safeLine + '</p>');
    } else if (/^(\+|•)\s+/.test(trimmed)) {
      htmlLines.push('<p class="essay-sample-line is-subbullet">' + safeLine + '</p>');
    } else {
      htmlLines.push('<p class="essay-sample-line">' + safeLine + '</p>');
    }
  }

  if (htmlLines.length === 0) {
    return '<p class="essay-sample-line">Đang cập nhật nội dung đáp án chuẩn cho câu hỏi này.</p>';
  }
  return htmlLines.join("");
}

function setSampleAnswerVisibility(visible) {
  isSampleAnswerVisible = Boolean(visible);
  const boxEl = document.getElementById("essay-sample-answer-box");
  const toggleBtn = document.getElementById("toggle-sample-answer-btn");

  if (boxEl) {
    boxEl.classList.toggle("is-visible", isSampleAnswerVisible);
  }
  if (toggleBtn) {
    toggleBtn.setAttribute("aria-expanded", isSampleAnswerVisible ? "true" : "false");
    toggleBtn.textContent = isSampleAnswerVisible ? "🙈 Ẩn đáp án chuẩn" : "📖 Xem đáp án chuẩn";
  }
}

function renderActiveEssayDetail() {
  const item = getActiveEssayQuestionObj();
  if (!item) return;

  const qId = item.id || ("tl-" + (item.number || 1));
  const qNum = Number(item.number) || 1;
  const paddedNum = String(qNum).padStart(2, "0");
  const chapLabel = getEssayChapterShortLabel(item.chapter || item.chapterId);
  const idxInFiltered = essayFilteredList.findIndex(function (x) { return x.id === qId; });

  const statActiveEl = document.getElementById("essay-stat-active-num");
  const badgeEl = document.getElementById("essay-active-chapter-badge");
  const posEl = document.getElementById("essay-position-indicator");
  const promptEl = document.getElementById("essay-active-prompt-text");
  const keywordsRowEl = document.getElementById("essay-active-keywords-row");
  const selectEl = document.getElementById("essay-prompt-select");
  const prevBtn = document.getElementById("essay-prev-btn");
  const nextBtn = document.getElementById("essay-next-btn");
  const answerInputEl = document.getElementById("essay-student-answer");
  const resultBoxEl = document.getElementById("essay-ai-result-box");
  const sampleTitleEl = document.getElementById("essay-sample-title");
  const sampleContentEl = document.getElementById("essay-sample-answer-content");

  if (statActiveEl) statActiveEl.textContent = "Câu " + paddedNum;
  if (badgeEl) badgeEl.textContent = "Câu " + paddedNum + " • " + chapLabel;
  if (posEl) {
    posEl.textContent =
      idxInFiltered !== -1
        ? ("Vị trí " + (idxInFiltered + 1) + " / " + essayFilteredList.length + " câu đang lọc")
        : ("Câu " + qNum + " / " + ALL_ESSAY_QUESTIONS.length);
  }
  if (promptEl) {
    promptEl.textContent = "Câu " + qNum + ": " + (item.question || item.prompt || "");
  }

  if (keywordsRowEl) {
    const kws = Array.isArray(item.keywords)
      ? item.keywords
      : (Array.isArray(item.rubricKeywords) ? item.rubricKeywords : []);
    keywordsRowEl.innerHTML = kws.map(function (kw) {
      return '<span class="essay-keyword-chip">🔑 ' + escapeHtml(kw) + '</span>';
    }).join("");
  }

  if (selectEl && selectEl.value !== qId) {
    selectEl.value = qId;
  }

  if (prevBtn) prevBtn.disabled = (idxInFiltered <= 0);
  if (nextBtn) nextBtn.disabled = (idxInFiltered === -1 || idxInFiltered >= essayFilteredList.length - 1);

  if (answerInputEl) {
    const savedDraft = Object.prototype.hasOwnProperty.call(essayDraftsByQuestion, qId)
      ? essayDraftsByQuestion[qId]
      : "";
    if (answerInputEl.value !== savedDraft) {
      answerInputEl.value = savedDraft;
    }
  }

  if (resultBoxEl) {
    const prevResultHtml = essayResultsByQuestion[qId] || "";
    if (prevResultHtml) {
      resultBoxEl.className = "essay-ai-result-box is-visible";
      resultBoxEl.innerHTML = prevResultHtml;
    } else {
      resultBoxEl.className = "essay-ai-result-box";
      resultBoxEl.innerHTML = "";
    }
  }

  if (sampleTitleEl) {
    sampleTitleEl.textContent = "Đáp án chuẩn — Câu " + qNum + " (" + chapLabel + ")";
  }
  if (sampleContentEl) {
    sampleContentEl.innerHTML = formatSampleAnswerSafeHtml(item.sampleAnswer || "");
  }

  // Đồng bộ trạng thái active trên danh sách cột trái
  const sidebarListEl = document.getElementById("essay-questions-sidebar-list");
  if (sidebarListEl) {
    sidebarListEl.querySelectorAll(".essay-list-item-btn").forEach(function (btn) {
      const isCurr = btn.getAttribute("data-essay-select-id") === qId;
      btn.classList.toggle("is-active", isCurr);
      btn.setAttribute("aria-selected", isCurr ? "true" : "false");
    });
  }
}

function selectEssayQuestion(targetQuestionId, options) {
  const opts = options || {};
  if (!targetQuestionId) return;

  // Lưu bản nháp hiện tại trước khi chuyển câu
  const answerInputEl = document.getElementById("essay-student-answer");
  if (answerInputEl && activeEssayQuestionId) {
    essayDraftsByQuestion[activeEssayQuestionId] = answerInputEl.value;
    persistEssayDraftsForUser();
  }

  activeEssayQuestionId = targetQuestionId;
  if (!opts.keepSampleOpen) {
    setSampleAnswerVisibility(false);
  }
  renderActiveEssayDetail();

  if (opts.scrollSidebarItem) {
    const sidebarListEl = document.getElementById("essay-questions-sidebar-list");
    if (sidebarListEl) {
      const activeBtn = sidebarListEl.querySelector('.essay-list-item-btn[data-essay-select-id="' + targetQuestionId + '"]');
      if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
        activeBtn.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }
}

function renderEssaySidebarAndDropdown() {
  const sidebarListEl = document.getElementById("essay-questions-sidebar-list");
  const selectEl = document.getElementById("essay-prompt-select");
  const listBadgeEl = document.getElementById("essay-list-count-badge");
  const statFilteredEl = document.getElementById("essay-stat-filtered");
  const searchMetaEl = document.getElementById("essay-search-result-meta");
  const emptyEl = document.getElementById("essay-empty-state");
  const workspaceEl = document.getElementById("essay-workspace-layout");

  const filteredCount = essayFilteredList.length;
  const totalCount = ALL_ESSAY_QUESTIONS.length;

  if (listBadgeEl) listBadgeEl.textContent = filteredCount + " câu";
  if (statFilteredEl) statFilteredEl.textContent = filteredCount + " câu";
  if (searchMetaEl) searchMetaEl.textContent = "Hiển thị " + filteredCount + " / " + totalCount + " câu hỏi";

  if (filteredCount === 0) {
    if (emptyEl) emptyEl.style.display = "block";
    if (workspaceEl) workspaceEl.style.display = "none";
    return;
  }

  if (emptyEl) emptyEl.style.display = "none";
  if (workspaceEl) workspaceEl.style.display = "";

  if (sidebarListEl) {
    sidebarListEl.innerHTML = essayFilteredList.map(function (item) {
      const isCurr = item.id === activeEssayQuestionId;
      const padded = String(item.number || 1).padStart(2, "0");
      const chapShort = getEssayChapterShortLabel(item.chapter);
      return (
        '<button type="button" role="option" aria-selected="' + (isCurr ? "true" : "false") + '"' +
          ' class="essay-list-item-btn' + (isCurr ? " is-active" : "") + '"' +
          ' data-essay-select-id="' + escapeHtml(item.id) + '">' +
          '<div class="essay-list-item-top">' +
            '<span>Câu ' + escapeHtml(padded) + '</span>' +
            '<span class="essay-list-item-chap">' + escapeHtml(chapShort) + '</span>' +
          '</div>' +
          '<div class="essay-list-item-question">' + escapeHtml(item.question || "") + '</div>' +
        '</button>'
      );
    }).join("");
  }

  if (selectEl) {
    selectEl.innerHTML = essayFilteredList.map(function (item) {
      const padded = String(item.number || 1).padStart(2, "0");
      const chapShort = getEssayChapterShortLabel(item.chapter).replace("Chương ", "Ch.");
      const shortQ = String(item.question || "").length > 88
        ? (String(item.question || "").slice(0, 88) + "...")
        : String(item.question || "");
      const selAttr = item.id === activeEssayQuestionId ? " selected" : "";
      return (
        '<option value="' + escapeHtml(item.id) + '"' + selAttr + '>' +
          'Câu ' + escapeHtml(padded) + ' (' + escapeHtml(chapShort) + ') — ' + escapeHtml(shortQ) +
        '</option>'
      );
    }).join("");
  }

  renderActiveEssayDetail();
}

function applyEssayFilterAndSearch(preserveActiveIfPresent) {
  document.querySelectorAll(".essay-filter-chap-btn").forEach(function (btn) {
    const isMatch = btn.getAttribute("data-essay-chapter") === essayChapterFilter;
    btn.className = isMatch
      ? "btn btn-primary btn-sm essay-filter-chap-btn"
      : "btn btn-secondary btn-sm essay-filter-chap-btn";
  });

  const clearBtn = document.getElementById("essay-search-clear-btn");
  const trimmedQ = String(essaySearchQuery || "").trim();
  if (clearBtn) {
    clearBtn.classList.toggle("is-visible", trimmedQ.length > 0);
  }

  essayFilteredList = ALL_ESSAY_QUESTIONS.filter(function (item) {
    const chapOk =
      essayChapterFilter === "all" ||
      normalizeEssayShortChap(item.chapter) === essayChapterFilter;
    if (!chapOk) return false;
    return matchesEssayQuery(item, trimmedQ);
  });

  const stillExists = essayFilteredList.some(function (item) {
    return item.id === activeEssayQuestionId;
  });

  if ((!preserveActiveIfPresent || !stillExists) && essayFilteredList.length > 0) {
    activeEssayQuestionId = essayFilteredList[0].id;
    setSampleAnswerVisibility(false);
  }

  renderEssaySidebarAndDropdown();
}

async function evaluateEssayWithGeminiAI() {
  const answerInputEl = document.getElementById("essay-student-answer");
  const resultBoxEl = document.getElementById("essay-ai-result-box");
  const submitBtnEl = document.getElementById("grade-essay-ai-btn");

  if (!answerInputEl || !resultBoxEl) return;
  const studentText = answerInputEl.value.trim();
  const promptObj = getActiveEssayQuestionObj();
  if (!promptObj) return;

  const qId = promptObj.id || "tl-1";
  const qNumber = promptObj.number || 1;
  const questionTitle = promptObj.question || promptObj.prompt || "";
  const firestoreChapId = mapEssayChapterToFirestoreId(promptObj.chapter || promptObj.chapterId);
  const fullChapTitle = getEssayChapterFullTitle(firestoreChapId);
  const keywords = Array.isArray(promptObj.keywords)
    ? promptObj.keywords
    : (Array.isArray(promptObj.rubricKeywords) ? promptObj.rubricKeywords : []);

  essayDraftsByQuestion[qId] = answerInputEl.value;
  persistEssayDraftsForUser();

  if (studentText.length < 10) {
    resultBoxEl.className = "essay-ai-result-box is-visible";
    resultBoxEl.innerHTML =
      "<strong style='color:var(--color-danger);'>⚠ Chưa có nội dung bài làm:</strong> Vui lòng nhập lập luận tự luận của bạn trước khi bấm chấm điểm.";
    return;
  }

  if (submitBtnEl) {
    submitBtnEl.disabled = true;
    submitBtnEl.textContent = "⏳ AI đang đối chiếu đáp án chuẩn & chấm điểm...";
  }

  let finalScore10 = 0;
  let feedbackHtml = "";

  // 1. Ưu tiên gọi Serverless Proxy (/api/ai)
  try {
    const aiResp = await callServerlessAiEndpoint({
      mode: "grade_essay",
      essayId: qId,
      questionNumber: qNumber,
      studentMajor: activeStudentMajor,
      studentAnswer: studentText
    });

    if (aiResp && aiResp.result && typeof aiResp.result.score10 === "number") {
      const grade = aiResp.result;
      if (Array.isArray(grade.missingKeywords) && grade.missingKeywords.length > 0) {
        recordMissingKeywordsForAdaptiveDrill(grade.missingKeywords);
      }
      finalScore10 = Math.round(Math.min(10, Math.max(0, Number(grade.score10) || 0)) * 10) / 10;

      const strengthsHtml = (grade.strengths && grade.strengths.length > 0)
        ? '<ul class="essay-grade-list">' + grade.strengths.map(function (s) { return '<li>' + escapeHtml(s) + '</li>'; }).join("") + '</ul>'
        : '<p style="font-size:0.85rem;color:var(--text-muted);margin:0;">Bài viết chưa nêu bật được luận điểm đúng trọng tâm nào.</p>';

      const improvementsHtml = (grade.improvements && grade.improvements.length > 0)
        ? '<ul class="essay-grade-list">' + grade.improvements.map(function (im) { return '<li>' + escapeHtml(im) + '</li>'; }).join("") + '</ul>'
        : '<p style="font-size:0.85rem;color:var(--color-success);margin:0;">Bài trình bày đã bao quát đầy đủ các luận điểm chính của đáp án chuẩn.</p>';

      const missingKwHtml = (grade.missingKeywords && grade.missingKeywords.length > 0)
        ? (
            '<div class="essay-grade-section">' +
              '<div class="essay-grade-sec-title">🔑 Từ khóa cốt lõi còn thiếu cần bổ sung</div>' +
              '<div class="essay-missing-kw-wrap">' +
                grade.missingKeywords.map(function (kw) {
                  return '<span class="essay-missing-kw-chip">+ ' + escapeHtml(kw) + '</span>';
                }).join("") +
              '</div>' +
            '</div>'
          )
        : (
            '<div class="essay-grade-section" style="border-left:4px solid var(--color-success);">' +
              '<div class="essay-grade-sec-title" style="margin-bottom:0;color:var(--color-success);">✓ Đã vận dụng đầy đủ các từ khóa triết học trọng tâm của câu hỏi</div>' +
            '</div>'
          );

      const methodHtml = grade.methodologyAdvice
        ? (
            '<div class="essay-grade-section is-methodology">' +
              '<div class="essay-grade-sec-title">🧭 Gợi ý phương pháp luận &amp; Liên hệ thực tiễn</div>' +
              '<p style="font-size:0.86rem;color:var(--text-secondary);margin:0;">' + escapeHtml(grade.methodologyAdvice) + '</p>' +
            '</div>'
          )
        : "";

      const modeBadgeText = "✨ Chấm tự động bởi Gemini AI";

      feedbackHtml =
        '<div class="essay-ai-structured">' +
          '<div class="essay-grade-header">' +
            '<div class="essay-grade-score-main">Điểm Tự luận Câu ' + escapeHtml(String(qNumber)) + ': <strong>' + finalScore10.toFixed(1) + ' / 10</strong> <span style="font-size:0.82rem;font-weight:600;color:var(--text-secondary);">(' + escapeHtml(fullChapTitle) + ')</span></div>' +
            '<span class="essay-mode-badge">' + modeBadgeText + '</span>' +
          '</div>' +
          '<div class="essay-grade-section is-strengths">' +
            '<div class="essay-grade-sec-title">✅ Điểm đạt được trong bài làm</div>' +
            strengthsHtml +
          '</div>' +
          '<div class="essay-grade-section is-improvements">' +
            '<div class="essay-grade-sec-title">🔧 Ý cần bổ sung theo Đáp án chuẩn</div>' +
            improvementsHtml +
          '</div>' +
          missingKwHtml +
          methodHtml +
          '<div style="font-size:0.8rem;color:var(--color-success);font-weight:700;">✓ Đã đồng bộ điểm Tự luận lên đám mây (tách riêng với điểm Trắc nghiệm).</div>' +
        '</div>';
    }
  } catch (aiErr) {
    console.warn("[Essay AI Serverless] Chuyển sang chế độ chấm từ khóa ngoại tuyến:", aiErr && aiErr.message ? aiErr.message : aiErr);
  }

  // 2. Fallback cục bộ khi mất mạng hoặc máy chủ AI tạm thời chưa phản hồi
  if (!feedbackHtml) {
    const lowerAns = studentText.toLowerCase();
    const normAns = normalizeSearchText(studentText);
    const matchedKeywords = [];
    const missingKeywords = [];

    keywords.forEach(function (kw) {
      const kwLow = String(kw || "").toLowerCase();
      const kwNorm = normalizeSearchText(kwLow);
      if (lowerAns.indexOf(kwLow) !== -1 || (kwNorm && normAns.indexOf(kwNorm) !== -1)) {
        matchedKeywords.push(kw);
      } else {
        missingKeywords.push(kw);
      }
    });

    const wordCount = studentText.split(/\s+/).filter(Boolean).length;

    // Yêu cầu tối thiểu >= 15 từ VÀ ít nhất 1 từ khóa đúng mới tính điểm nội dung; bài quá ngắn/vô nghĩa chấm 0–2 điểm
    if (wordCount < 15) {
      finalScore10 = wordCount >= 8 ? 1.0 : 0.5;
    } else if (keywords.length > 0 && matchedKeywords.length === 0) {
      finalScore10 = wordCount >= 50 ? 2.0 : 1.5;
    } else {
      const kwRatio = keywords.length > 0 ? (matchedKeywords.length / keywords.length) : 0.5;
      const lengthBonus = wordCount >= 180 ? 1.8 : (wordCount >= 100 ? 1.2 : (wordCount >= 45 ? 0.6 : 0.2));
      const rawRubricScore = 3.6 + (kwRatio * 4.1) + lengthBonus;
      finalScore10 = Math.round(Math.min(9.2, Math.max(2.5, rawRubricScore)) * 10) / 10;
    }

    const offlineStrengthText =
      (wordCount >= 15 && matchedKeywords.length > 0)
        ? ('Đã trình bày ' + wordCount + ' từ và vận dụng đúng ' + matchedKeywords.length + '/' + keywords.length + ' thuật ngữ cốt lõi: ' + escapeHtml(matchedKeywords.join(", ")) + '.')
        : ('Bài viết hiện dài ' + wordCount + ' từ, chưa đạt ngưỡng lập luận tối thiểu (>= 15 từ kèm ít nhất 1 thuật ngữ triết học trọng tâm).');

    feedbackHtml =
      '<div class="essay-ai-structured">' +
        '<div class="essay-grade-header">' +
          '<div class="essay-grade-score-main">Điểm Sơ bộ Câu ' + escapeHtml(String(qNumber)) + ': <strong>' + finalScore10.toFixed(1) + ' / 10</strong> <span style="font-size:0.82rem;font-weight:600;color:var(--text-secondary);">(' + escapeHtml(fullChapTitle) + ')</span></div>' +
          '<span class="essay-mode-badge is-offline">⚡ Chấm sơ bộ ngoại tuyến theo từ khóa</span>' +
        '</div>' +
        '<div class="essay-grade-section is-strengths">' +
          '<div class="essay-grade-sec-title">✅ Đánh giá từ khóa &amp; dung lượng</div>' +
          '<p style="font-size:0.86rem;color:var(--text-secondary);margin:0;">' + offlineStrengthText + '</p>' +
        '</div>' +
        (missingKeywords.length > 0
          ? (
              '<div class="essay-grade-section">' +
                '<div class="essay-grade-sec-title">🔑 Từ khóa còn thiếu cần bổ sung</div>' +
                '<div class="essay-missing-kw-wrap">' +
                  missingKeywords.map(function (kw) {
                    return '<span class="essay-missing-kw-chip">+ ' + escapeHtml(kw) + '</span>';
                  }).join("") +
                '</div>' +
              '</div>'
            )
          : '') +
        '<div class="essay-grade-section is-methodology">' +
          '<div class="essay-grade-sec-title">🧭 Gợi ý phương pháp luận</div>' +
          '<p style="font-size:0.86rem;color:var(--text-secondary);margin:0;">Hãy bấm nút <strong>"📖 Xem đáp án chuẩn"</strong> để đối chiếu đầy đủ 3 phần: Khái niệm cốt lõi, Mối quan hệ biện chứng và Ý nghĩa phương pháp luận.</p>' +
        '</div>' +
      '</div>';
  }

  essayResultsByQuestion[qId] = feedbackHtml;
  resultBoxEl.className = "essay-ai-result-box is-visible";
  resultBoxEl.innerHTML = feedbackHtml;

  if (submitBtnEl) {
    submitBtnEl.disabled = false;
    submitBtnEl.textContent = "✨ Chấm điểm Tự luận bằng AI";
  }

  if (activeStudentUser) {
    const savedEssay = await saveEssayProgressToFirestore(activeStudentUser.uid, firestoreChapId, {
      score10: finalScore10,
      chapterTitle: fullChapTitle
    });
    if (savedEssay) {
      studentProgressMap[firestoreChapId] = Object.assign(
        {},
        studentProgressMap[firestoreChapId] || {},
        savedEssay
      );
    }
    renderLearningJourneyView();
    await recordStudyActivityForStreak("essay", 1);
  }
}

async function loadDynamicCourseData(jsonPath) {
  try {
    const response = await fetch(jsonPath, { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const parsedData = await response.json();

    if (parsedData && parsedData.lessons && typeof parsedData.lessons === "object") {
      LESSONS_DATA = parsedData.lessons;
      const keys = getLessonKeys();
      if (!LESSONS_DATA[currentLessonId] && keys.length > 0) {
        currentLessonId = keys[0];
      }
    }

    if (Array.isArray(parsedData)) {
      ALL_QUIZ_QUESTIONS = parsedData;
    } else if (parsedData && Array.isArray(parsedData.questions)) {
      ALL_QUIZ_QUESTIONS = parsedData.questions;
    }

    if (parsedData && Array.isArray(parsedData.essayPrompts)) {
      ESSAY_PROMPTS_DATA = parsedData.essayPrompts;
    }

    if (parsedData && Array.isArray(parsedData.essayQuestions)) {
      ALL_ESSAY_QUESTIONS = parsedData.essayQuestions;
    } else if (ESSAY_PROMPTS_DATA.length > 0) {
      ALL_ESSAY_QUESTIONS = ESSAY_PROMPTS_DATA.map(function (ep, idx) {
        return {
          id: ep.id || ("tl-" + (idx + 1)),
          number: idx + 1,
          chapter: normalizeEssayShortChap(ep.chapterId),
          question: ep.prompt || "",
          sampleAnswer: "",
          keywords: Array.isArray(ep.rubricKeywords) ? ep.rubricKeywords : []
        };
      });
    }

    if (parsedData && Array.isArray(parsedData.flashcards)) {
      ALL_FLASHCARDS = parsedData.flashcards;
    }

    buildGlobalSearchIndex();
  } catch (err) {
    console.error("[Data Load Error] Không thể tải data.json:", err);
    showFriendlyBanner("Không thể tải dữ liệu bài học từ data.json. Vui lòng thử tải lại trang.", "warning");
  }

  sanitizeCompletedLessonsSet();
  if (!isInitialLessonBootstrap && currentLessonId) {
    selectLesson(currentLessonId);
  }
  updateQuizFilterButtonsCount();
  applyQuizChapterFilter(currentQuizChapterFilter);
  updateEssayFilterButtonsCount();
  applyEssayFilterAndSearch(true);
  renderLearningJourneyView();
}


/* ============================================================================
   CHUYỂN ĐỔI 4 CHẾ ĐỘ TRONG MỤC 3 ("PHÒNG LUYỆN TẬP")
   ============================================================================ */

function switchPracticeMode(targetPaneId) {
  activePracticeModeId = targetPaneId;
  document.querySelectorAll(".practice-mode-tab-btn").forEach(function (btn) {
    const isMatch = btn.getAttribute("data-practice-mode") === targetPaneId;
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-selected", isMatch ? "true" : "false");
  });
  document.querySelectorAll(".practice-mode-pane").forEach(function (pane) {
    pane.classList.toggle("is-active", pane.id === targetPaneId);
  });

  if (targetPaneId === "practice-pane-essay") {
    applyEssayFilterAndSearch(true);
  } else if (targetPaneId === "practice-pane-flashcards") {
    rebuildFlashcardsDeck(false);
  } else if (targetPaneId === "practice-pane-exam") {
    updateMockExamSoftLockBanner();
  }
}

/* ============================================================================
   TÍNH NĂNG 1: THẺ GHI NHỚ NHANH (FLASHCARDS 3D) LƯU TIẾN ĐỘ THEO user.uid
   ============================================================================ */

function getFlashcardStorageKey(uid) {
  return "triet_hoc_flashcards_" + (uid || "guest");
}

function getAiFlashcardsStorageKey(uid) {
  return "triet_hoc_ai_flashcards_" + (uid || "guest");
}

function getAllFlashcardsCombined() {
  return (ALL_FLASHCARDS || []).concat(aiGeneratedFlashcards || []);
}

function loadAiFlashcardsForUser(uid) {
  aiGeneratedFlashcards = [];
  if (!uid) return;
  try {
    const raw = localStorage.getItem(getAiFlashcardsStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        aiGeneratedFlashcards = parsed.filter(function (c) { return c && c.id && c.front && c.definition; });
      }
    }
  } catch (e) {}
  updateAiFlashcardUiControls();
}

function persistAiFlashcardsForUser() {
  if (!activeStudentUser || !activeStudentUser.uid) return;
  try {
    localStorage.setItem(
      getAiFlashcardsStorageKey(activeStudentUser.uid),
      JSON.stringify((aiGeneratedFlashcards || []).slice(0, 30))
    );
  } catch (e) {}
}

function updateAiFlashcardUiControls() {
  const count = (aiGeneratedFlashcards || []).length;
  const clearBtn = document.getElementById("ai-clear-fc-drill-btn");
  const clearCountEl = document.getElementById("ai-fc-count");
  const aiChapBtn = document.getElementById("fc-chap-btn-ai");
  const aiTabCountEl = document.getElementById("ai-fc-tab-count");

  if (clearCountEl) clearCountEl.textContent = String(count);
  if (aiTabCountEl) aiTabCountEl.textContent = String(count);
  if (clearBtn) clearBtn.style.display = count > 0 ? "inline-flex" : "none";
  if (aiChapBtn) aiChapBtn.style.display = count > 0 ? "inline-flex" : "none";
}

async function loadFlashcardStateForUser(uid) {
  fcMemoryMap = {};
  if (!uid) return;

  try {
    const raw = localStorage.getItem(getFlashcardStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        fcMemoryMap = parsed;
      }
    }
  } catch (e) {}

  try {
    if (db) {
      const learningRef = doc(db, "users", uid, "learning_data", "flashcards_state");
      const snap = await getDoc(learningRef);
      if (snap.exists()) {
        const data = snap.data();
        if (data && data.cardsStatus && typeof data.cardsStatus === "object") {
          fcMemoryMap = Object.assign({}, fcMemoryMap, data.cardsStatus);
          try {
            localStorage.setItem(getFlashcardStorageKey(uid), JSON.stringify(fcMemoryMap));
          } catch (e) {}
        }
      } else {
        // Đọc chuyển tiếp 1 lần nếu người dùng từng có dữ liệu cũ ở progress/flashcards_state
        const legacyRef = doc(db, "users", uid, "progress", "flashcards_state");
        const legacySnap = await getDoc(legacyRef);
        if (legacySnap.exists()) {
          const legacyData = legacySnap.data();
          if (legacyData && legacyData.cardsStatus && typeof legacyData.cardsStatus === "object") {
            fcMemoryMap = Object.assign({}, fcMemoryMap, legacyData.cardsStatus);
            try {
              localStorage.setItem(getFlashcardStorageKey(uid), JSON.stringify(fcMemoryMap));
            } catch (e) {}
          }
        }
      }
    }
  } catch (err) {
    console.error("[Flashcards] Lỗi tải trạng thái từ đám mây:", err);
  }
}

async function persistFlashcardStateForUser() {
  if (!activeStudentUser) return;
  const uid = activeStudentUser.uid;

  try {
    localStorage.setItem(getFlashcardStorageKey(uid), JSON.stringify(fcMemoryMap));
  } catch (e) {}

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "flashcards_state");
      await setDoc(
        ref,
        {
          uid: uid,
          cardsStatus: fcMemoryMap,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.error("[Flashcards] Không thể đồng bộ trạng thái thẻ lên Firestore:", err);
  }
}

function updateFlashcardsProgressBar() {
  const combinedCards = getAllFlashcardsCombined();
  const totalAll = combinedCards.length;
  const masteredCount = combinedCards.filter(function (c) {
    return fcMemoryMap[c.id] === "mastered";
  }).length;
  const pct = totalAll > 0 ? Math.round((masteredCount / totalAll) * 100) : 0;

  const progressTextEl = document.getElementById("fc-progress-text");
  const progressBarEl = document.getElementById("fc-progress-bar");
  if (progressTextEl) progressTextEl.textContent = "Đã thuộc " + masteredCount + "/" + totalAll + " thẻ";
  if (progressBarEl) progressBarEl.style.width = pct + "%";
  updateAiFlashcardUiControls();
}

function rebuildFlashcardsDeck(shouldShuffle) {
  let filtered = getAllFlashcardsCombined().filter(function (card) {
    const chapMatch = (fcChapterFilter === "all") || (card.chapterId === fcChapterFilter);
    const statusMatch = (fcStatusFilter === "all") || (fcMemoryMap[card.id] !== "mastered");
    return chapMatch && statusMatch;
  });

  if (shouldShuffle) {
    filtered = shuffleArrayCopy(filtered);
  }

  fcFilteredList = filtered;
  if (fcCurrentIndex >= fcFilteredList.length) {
    fcCurrentIndex = 0;
  }
  fcIsFlipped = false;
  renderActiveFlashcard();
}

function renderActiveFlashcard() {
  updateFlashcardsProgressBar();

  const emptyEl = document.getElementById("fc-empty-notice");
  const stageEl = document.getElementById("fc-card-stage");
  const idxCounterEl = document.getElementById("fc-index-counter");

  if (!fcFilteredList || fcFilteredList.length === 0) {
    if (emptyEl) emptyEl.style.display = "block";
    if (stageEl) stageEl.style.display = "none";
    if (idxCounterEl) idxCounterEl.textContent = "Thẻ 0 / 0";
    return;
  }

  if (emptyEl) emptyEl.style.display = "none";
  if (stageEl) stageEl.style.display = "block";

  const card = fcFilteredList[fcCurrentIndex];
  const isMastered = fcMemoryMap[card.id] === "mastered";

  const innerEl = document.getElementById("fc-card-inner");
  const frontChapEl = document.getElementById("fc-front-chapter");
  const frontTitleEl = document.getElementById("fc-front-title");
  const frontPillEl = document.getElementById("fc-front-status-pill");
  const backChapEl = document.getElementById("fc-back-chapter");
  const backTitleEl = document.getElementById("fc-back-title");
  const backDefEl = document.getElementById("fc-back-definition");
  const backMethEl = document.getElementById("fc-back-methodology");
  const prevBtn = document.getElementById("fc-prev-btn");
  const nextBtn = document.getElementById("fc-next-btn");

  if (innerEl) innerEl.classList.toggle("is-flipped", fcIsFlipped);
  if (frontChapEl) frontChapEl.textContent = card.chapter || "Triết học Mác - Lênin";
  if (frontTitleEl) frontTitleEl.textContent = card.front || "";
  if (frontPillEl) {
    frontPillEl.textContent = isMastered ? "✅ Đã thuộc" : "🔄 Cần ôn lại";
    frontPillEl.className = "flashcard-status-pill " + (isMastered ? "is-mastered" : "is-review");
  }
  if (backChapEl) backChapEl.textContent = card.chapter || "Triết học Mác - Lênin";
  if (backTitleEl) backTitleEl.textContent = card.front || "";
  if (backDefEl) backDefEl.textContent = card.definition || "";
  if (backMethEl) backMethEl.textContent = card.methodology || "";
  if (idxCounterEl) idxCounterEl.textContent = "Thẻ " + (fcCurrentIndex + 1) + " / " + fcFilteredList.length;

  if (prevBtn) prevBtn.disabled = (fcCurrentIndex <= 0);
  if (nextBtn) nextBtn.disabled = (fcCurrentIndex >= fcFilteredList.length - 1);
}

function flipCurrentFlashcard() {
  if (!fcFilteredList || fcFilteredList.length === 0) return;
  fcIsFlipped = !fcIsFlipped;
  const innerEl = document.getElementById("fc-card-inner");
  if (innerEl) innerEl.classList.toggle("is-flipped", fcIsFlipped);
}

async function markCurrentFlashcardStatus(statusVal) {
  if (!fcFilteredList || fcFilteredList.length === 0) return;
  const card = fcFilteredList[fcCurrentIndex];
  if (!card) return;

  fcMemoryMap[card.id] = statusVal;
  await persistFlashcardStateForUser();
  await recordStudyActivityForStreak("flashcard", 1);

  if (fcStatusFilter === "review" && statusVal === "mastered") {
    rebuildFlashcardsDeck(false);
  } else {
    if (fcCurrentIndex < fcFilteredList.length - 1) {
      fcCurrentIndex += 1;
    }
    fcIsFlipped = false;
    renderActiveFlashcard();
  }
}

/* ============================================================================
   TÍNH NĂNG 2: CHẾ ĐỘ THI THỬ TỔNG HỢP CÓ BẤM GIỜ (MOCK EXAM 45 PHÚT)
   ============================================================================ */

function shuffleArrayCopy(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function formatSecondsMMSS(totalSec) {
  const safe = Math.max(0, Number(totalSec) || 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
}

function formatDurationVietnamese(elapsedSec) {
  const safe = Math.max(1, Number(elapsedSec) || 1);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return mins + " phút " + secs + " giây";
}

function formatDurationHHMMSS(totalSec) {
  const safe = Math.max(0, Math.round(Number(totalSec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return (
    String(hrs).padStart(2, "0") + ":" +
    String(mins).padStart(2, "0") + ":" +
    String(secs).padStart(2, "0")
  );
}

function getResultEncouragementText(correctCount, totalCount) {
  const safeTotal = Math.max(1, Number(totalCount) || 1);
  const pct = (Math.max(0, Number(correctCount) || 0) / safeTotal) * 100;
  if (pct >= 80) {
    return "Cú Phi khen bạn! Tư duy biện chứng của bạn rất sắc bén và vững vàng!";
  }
  if (pct >= 60) {
    return "Quá ổn rồi! Cú Phi tin bạn luyện thêm chút nữa sẽ đạt điểm tuyệt đối luôn nha!";
  }
  return "Khởi đầu tốt rồi! Cú Phi sẽ cùng bạn lấp đầy các lỗ hổng kiến thức nhé!";
}

/**
 * Vẽ inline SVG Linh vật Cú Phi dùng chung toàn web (Cú cam đeo kính tròn, quàng khăn sọc xanh trắng, đũa phép phát sáng)
 * @param {number} [size=176]
 * @param {boolean} [animated=true]
 * @returns {string}
 */
function getCuPhiMascotSvg(size, animated) {
  const safeSize = Math.max(20, Number(size) || 176);
  const showStars = animated !== false && safeSize >= 50;
  const starsHtml = showStars
    ? (
        '<g class="result-mascot-star">' +
          '<path d="M36 42L39.5 50.5L48 54L39.5 57.5L36 66L32.5 57.5L24 54L32.5 50.5L36 42Z" fill="#FDE047"/>' +
        '</g>' +
        '<g class="result-mascot-star is-delay-1">' +
          '<path d="M162 28L165 35L172 38L165 41L162 48L159 41L152 38L159 35L162 28Z" fill="#FEF08A"/>' +
        '</g>' +
        '<g class="result-mascot-star is-delay-2">' +
          '<circle cx="171" cy="79" r="4.5" fill="#FDE047"/>' +
          '<circle cx="29" cy="103" r="3.5" fill="#BFDBFE"/>' +
        '</g>'
      )
    : "";

  return (
    '<svg class="result-mascot-svg" width="' + safeSize + '" height="' + safeSize + '" viewBox="0 0 200 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<ellipse cx="100" cy="158" rx="54" ry="9" fill="#0F172A" fill-opacity="0.22"/>' +
      starsHtml +
      '<path d="M62 118C62 96 78 86 100 86C122 86 138 96 138 118V142C138 148 133 152 126 152H74C67 152 62 148 62 142V118Z" fill="#EA580C"/>' +
      '<ellipse cx="100" cy="126" rx="22" ry="18" fill="#FFEDD5"/>' +
      '<path d="M68 36L85 52L59 66L68 36Z" fill="#F97316"/>' +
      '<path d="M132 36L115 52L141 66L132 36Z" fill="#F97316"/>' +
      '<path d="M71 44L81 53L65 61L71 44Z" fill="#FDBA74"/>' +
      '<path d="M129 44L119 53L135 61L129 44Z" fill="#FDBA74"/>' +
      '<circle cx="100" cy="70" r="37" fill="#FB923C"/>' +
      '<ellipse cx="100" cy="79" rx="27" ry="20" fill="#FED7AA"/>' +
      '<ellipse cx="75" cy="80" rx="6" ry="3.5" fill="#F43F5E" fill-opacity="0.35"/>' +
      '<ellipse cx="125" cy="80" rx="6" ry="3.5" fill="#F43F5E" fill-opacity="0.35"/>' +
      '<circle cx="84" cy="68" r="13.5" fill="#FFFFFF" stroke="#1E293B" stroke-width="3.2"/>' +
      '<circle cx="116" cy="68" r="13.5" fill="#FFFFFF" stroke="#1E293B" stroke-width="3.2"/>' +
      '<line x1="97.5" y1="68" x2="102.5" y2="68" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>' +
      '<circle cx="85" cy="68" r="5" fill="#0F172A"/>' +
      '<circle cx="115" cy="68" r="5" fill="#0F172A"/>' +
      '<circle cx="87" cy="66" r="1.8" fill="#FFFFFF"/>' +
      '<circle cx="117" cy="66" r="1.8" fill="#FFFFFF"/>' +
      '<path d="M96 77L100 84L104 77Z" fill="#D97706"/>' +
      '<path d="M68 99C78 106 122 106 132 99C135 105 133 113 126 115C110 119 90 119 74 115C67 113 65 105 68 99Z" fill="#1D4ED8"/>' +
      '<path d="M77 104L82 115M91 106L94 117M109 106L106 117M123 104L118 115" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M111 113L122 136L106 139L100 116Z" fill="#1E40AF"/>' +
      '<path d="M134 116C144 111 151 102 154 94" stroke="#FB923C" stroke-width="11" stroke-linecap="round"/>' +
      '<line x1="150" y1="98" x2="167" y2="63" stroke="#78350F" stroke-width="4.5" stroke-linecap="round"/>' +
      '<circle cx="168" cy="61" r="8" fill="#FDE047" fill-opacity="0.42"/>' +
      '<path d="M168 51L170.5 57.5L177 60L170.5 62.5L168 69L165.5 62.5L159 60L165.5 57.5L168 51Z" fill="#FACC15"/>' +
    '</svg>'
  );
}

function hydrateCuPhiStaticAvatars() {
  const slots = [
    { id: "ai-tutor-fab-avatar", size: 64, animated: true },
    { id: "ai-tutor-header-avatar", size: 32, animated: false },
    { id: "cuphi-overview-avatar", size: 50, animated: true },
    { id: "cuphi-materials-avatar", size: 34, animated: false },
    { id: "companion-profile-avatar", size: 72, animated: true }
  ];
  slots.forEach(function (s) {
    const el = document.getElementById(s.id);
    if (el) {
      el.innerHTML = getCuPhiMascotSvg(s.size, s.animated);
    }
  });
}

const cuPhiSpeechState = {
  context: "welcome",
  quoteIndex: 0,
  dismissed: false,
  lastMeta: {}
};

function getStudentShortFirstName() {
  const rawName = activeStudentUser && activeStudentUser.displayName
    ? String(activeStudentUser.displayName).trim()
    : "";
  if (!rawName) return "bạn";
  const parts = rawName.split(/\s+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : "bạn";
}

function getCuPhiSpeechQuotesForContext(contextType, meta) {
  const name = getStudentShortFirstName();
  const lessonObj = (currentLessonId && LESSONS_DATA[currentLessonId]) ? LESSONS_DATA[currentLessonId] : null;
  const lessonBadge = lessonObj ? (lessonObj.badge || lessonObj.title || "chuyên đề này") : "chuyên đề này";

  if (contextType === "materials") {
    return [
      "Chuyên đề này có quy luật hay ra thi lắm đó, chỗ nào khó hiểu cứ bấm vào Cú Phi nha!",
      "Đang học " + lessonBadge + " rồi! Muốn Cú Phi tóm tắt ngắn gọn hay lấy ví dụ Việt Nam dễ nhớ không?",
      "Đọc xong ý chính nhớ bấm 'Hoàn thành' và thử giải 1 câu vận dụng cùng Cú Phi nhé!"
    ];
  }
  if (contextType === "correct") {
    return [
      "Đỉnh quá! Bạn vừa ghi điểm chuẩn xác, giữ vững phong độ này nhé! 🔥",
      "Chuẩn không cần chỉnh! Tư duy biện chứng của " + name + " đang lên tay rõ rệt luôn đó! ✨",
      "Quá xuất sắc! Tiếp đà này chinh phục trọn bộ 3 chương nào! 🏆"
    ];
  }
  if (contextType === "wrong") {
    return [
      "Sai một chút không sao cả, Cú Phi ở đây để cùng bạn bóc tách bẫy này!",
      "Đừng nản nha " + name + "! Mỗi câu sai hôm nay là một cái bẫy bạn sẽ tránh được trong phòng thi!",
      "Cú Phi đã ghi chú lại câu này rồi, bấm vào mình nếu muốn giảng lại thật dễ hiểu nhé 🦉"
    ];
  }
  if (contextType === "exam_done") {
    const score = meta && Number.isFinite(Number(meta.score10)) ? Number(meta.score10) : 0;
    if (score >= 8) {
      return [
        "Quá đỉnh " + name + " ơi (" + score.toFixed(1) + "/10)! Xem ngay nhận xét chi tiết của Cú Phi bên dưới nhé! 🎉",
        "Phong độ rất ấn tượng! Bấm Cú Phi nếu muốn đào sâu thêm câu tự luận vận dụng nha!"
      ];
    }
    return [
      "Hoàn thành bài thi thử rồi! Cú Phi đã viết xong nhận xét lỗ hổng kiến thức cho " + name + " rồi đó 🦉",
      "Mỗi đề thi thử là một bước tiến! Cùng Cú Phi xem phần cần ôn ngay trước kỳ thi nhé!"
    ];
  }
  return [
    "Chào " + name + "! Hôm nay Cú Phi đồng hành cùng bạn chinh phục mục tiêu 10 câu hỏi nhé! 💪",
    "Chào " + name + "! Mỗi ngày ôn đều 10–15 phút cùng Cú Phi là nắm chắc điểm A Triết học!",
    "Thấy căng thẳng hay bí khái niệm nào thì cứ bấm vào Cú Phi để trò chuyện & giải đáp nha 🦉"
  ];
}

function syncCuPhiSpeechBubbleVisibility() {
  const bubbleEl = document.getElementById("cuphi-speech-bubble");
  if (!bubbleEl) return;
  const shouldHide = Boolean(
    !userSettings.showFloatingMascot ||
    aiTutorState.isOpen ||
    cuPhiSpeechState.dismissed ||
    currentActiveViewId === "view-companion"
  );
  bubbleEl.classList.toggle("is-hidden", shouldHide);
}

function updateCuPhiSpeechBubble(contextType, options) {
  const opts = options || {};
  const nextContext = contextType || cuPhiSpeechState.context || "welcome";
  if (nextContext !== cuPhiSpeechState.context || !opts.cycleNext) {
    cuPhiSpeechState.context = nextContext;
    cuPhiSpeechState.quoteIndex = 0;
    cuPhiSpeechState.lastMeta = opts.score10 !== undefined ? { score10: opts.score10 } : {};
  } else {
    cuPhiSpeechState.quoteIndex += 1;
  }

  const quotes = getCuPhiSpeechQuotesForContext(cuPhiSpeechState.context, cuPhiSpeechState.lastMeta);
  const chosenQuote = quotes[cuPhiSpeechState.quoteIndex % quotes.length] || quotes[0];
  const textEl = document.getElementById("cuphi-speech-text");
  if (textEl) {
    textEl.textContent = chosenQuote;
  }

  if (opts.forceShow && !aiTutorState.isOpen) {
    cuPhiSpeechState.dismissed = false;
  }
  syncCuPhiSpeechBubbleVisibility();
}

function updateResultHeroRankBadge(containerId, rankTitle) {
  const hostEl = document.getElementById(containerId || "");
  if (!hostEl || !rankTitle) return;
  const badgeEl = hostEl.querySelector(".result-mascot-badge");
  if (badgeEl) {
    badgeEl.textContent = rankTitle;
  }
}

function buildCuPhiAssessmentReportHtml(report, options) {
  const opts = options || {};
  if (!report) return "";

  const weakestChapNum = Math.min(3, Math.max(1, Number(opts.weakestChapNum) || 1));
  const ctaAttrName = opts.ctaAttrName || "data-cuphi-open-priority-chapter";
  const headerTitle = opts.headerTitle || "🦉 Nhận xét tổng quan từ Cú Phi";
  const roadmapTitle = opts.roadmapTitle || "🧭 Lộ trình 3 bước Cú Phi đề xuất cho bạn";
  const ctaPrefix = opts.ctaPrefix || ("Ưu tiên ôn tập ngay tại Chương " + weakestChapNum + " để bứt phá điểm số nhanh nhất:");
  const ctaButtonText = opts.ctaButtonText || ("🚀 Mở ngay Chương " + weakestChapNum + " để ôn trước tiên →");

  const sourceBadge = report.isFallback
    ? '<span class="academic-badge">📊 Cú Phi phân tích theo Giáo trình</span>'
    : '<span class="academic-badge">✨ Nhận xét chuyên sâu từ Cú Phi AI</span>';

  const toListItems = function (arr) {
    return (Array.isArray(arr) ? arr : []).map(function (item) {
      return "<li>" + escapeHtml(item) + "</li>";
    }).join("");
  };

  const roadmapStepsHtml = (Array.isArray(report.actionableRoadmap) ? report.actionableRoadmap : []).map(function (step, idx) {
    return (
      '<div class="diag-ai-roadmap-step">' +
        '<span class="diag-ai-roadmap-num">' + (idx + 1) + '</span>' +
        '<span>' + escapeHtml(step) + '</span>' +
      '</div>'
    );
  }).join("");

  const ctaHtml = opts.showPriorityCta === false
    ? ""
    : (
      '<div class="diag-ai-roadmap-cta-row">' +
        '<span class="diag-ai-roadmap-cta-note">' + escapeHtml(ctaPrefix) + '</span>' +
        '<button type="button" class="btn btn-primary btn-sm" ' + ctaAttrName + '="' + weakestChapNum + '">' +
          escapeHtml(ctaButtonText) +
        '</button>' +
      '</div>'
    );

  return (
    '<div class="diag-ai-report-header">' +
      '<div class="diag-ai-report-title-wrap">' +
        '<div class="diag-ai-report-avatar" aria-hidden="true">' + getCuPhiMascotSvg(38, false) + '</div>' +
        '<h3 class="diag-ai-report-title">' + escapeHtml(headerTitle) + '</h3>' +
      '</div>' +
      sourceBadge +
    '</div>' +
    '<div class="diag-ai-overall-box">' + formatAiSafeRichHtml(report.overallEvaluation) + '</div>' +
    '<div class="diag-ai-two-col-grid">' +
      '<div class="diag-ai-card is-strengths">' +
        '<div class="diag-ai-card-title">✅ Điểm mạnh đã nắm vững (từ các câu làm đúng)</div>' +
        '<ul class="diag-ai-card-list">' + toListItems(report.masteredStrengths) + '</ul>' +
      '</div>' +
      '<div class="diag-ai-card is-gaps">' +
        '<div class="diag-ai-card-title">⚠️ Lỗ hổng kiến thức cần lấp đầy (từ các câu sai/bỏ qua)</div>' +
        '<ul class="diag-ai-card-list">' + toListItems(report.errorGapsAnalysis) + '</ul>' +
      '</div>' +
    '</div>' +
    '<div class="diag-ai-roadmap-band">' +
      '<div class="diag-ai-card-title">' + escapeHtml(roadmapTitle) + '</div>' +
      '<div class="diag-ai-roadmap-list">' + roadmapStepsHtml + '</div>' +
      ctaHtml +
    '</div>'
  );
}

function getValidMistakeQuestionIdsList() {
  if (!mistakeQuestionIds || mistakeQuestionIds.size === 0) return [];
  if (!Array.isArray(ALL_QUIZ_QUESTIONS) || ALL_QUIZ_QUESTIONS.length === 0) {
    return Array.from(mistakeQuestionIds);
  }
  const validSet = new Set(ALL_QUIZ_QUESTIONS.map(function (q) { return q && q.id; }).filter(Boolean));
  return Array.from(mistakeQuestionIds).filter(function (id) { return validSet.has(id); });
}

function renderCuPhiCompanionWidgets() {
  const overviewMsgEl = document.getElementById("cuphi-overview-message");
  const overviewActionBtn = document.getElementById("cuphi-overview-action-btn");
  const materialsTipEl = document.getElementById("cuphi-materials-tip-text");
  const companionMistakeCountEl = document.getElementById("companion-mistakes-count");

  const nextLessonId = getFirstUnlockedIncompleteLesson();
  const nextLessonObj = (nextLessonId && LESSONS_DATA[nextLessonId]) ? LESSONS_DATA[nextLessonId] : null;
  const mistakeCount = getValidMistakeQuestionIdsList().length;
  const streakDays = getEffectiveStudyStreakDays();

  if (companionMistakeCountEl) {
    companionMistakeCountEl.textContent = String(mistakeCount);
  }

  if (overviewMsgEl) {
    const streakPrefix = streakDays > 0
      ? ("Tuyệt vời! Bạn đang giữ chuỗi <strong>" + streakDays + " ngày</strong> tự học liên tiếp. ")
      : "Cú Phi chào bạn! Hôm nay bắt đầu giữ chuỗi tự học mỗi ngày nhé. ";

    if (mistakeCount > 0) {
      overviewMsgEl.innerHTML =
        streakPrefix +
        "Bạn đang có <strong>" + mistakeCount + " câu</strong> trong mục <em>Câu hay làm sai</em> — ôn dứt điểm cùng Cú Phi ngay nhé!";
      if (overviewActionBtn) {
        overviewActionBtn.textContent = "⚡ Ôn " + mistakeCount + " câu sai cùng Cú Phi";
        overviewActionBtn.setAttribute("data-cuphi-action", "mistakes");
        overviewActionBtn.removeAttribute("data-lesson-id");
      }
    } else if (nextLessonObj) {
      overviewMsgEl.innerHTML =
        streakPrefix +
        "Mục tiêu kế tiếp đang chờ bạn chinh phục là <strong>" +
        escapeHtml((nextLessonObj.badge ? nextLessonObj.badge + " — " : "") + nextLessonObj.title) +
        "</strong>.";
      if (overviewActionBtn) {
        overviewActionBtn.textContent = "⚡ Học ngay bài kế tiếp";
        overviewActionBtn.setAttribute("data-cuphi-action", "lesson");
        overviewActionBtn.setAttribute("data-lesson-id", nextLessonId);
      }
    } else {
      overviewMsgEl.innerHTML =
        streakPrefix +
        "Bạn đã hoàn thành toàn bộ chuyên đề! Hãy vào Phòng thi thử 45 phút để tổng ôn kiến thức cùng Cú Phi.";
      if (overviewActionBtn) {
        overviewActionBtn.textContent = "⚡ Thi thử 45 phút ngay";
        overviewActionBtn.setAttribute("data-cuphi-action", "mock");
        overviewActionBtn.removeAttribute("data-lesson-id");
      }
    }
  }

  if (materialsTipEl) {
    const activeLesson = (currentLessonId && LESSONS_DATA[currentLessonId]) ? LESSONS_DATA[currentLessonId] : null;
    if (activeLesson) {
      const focusText = activeLesson.shortDesc || activeLesson.summary || activeLesson.title || "";
      materialsTipEl.textContent = (activeLesson.badge ? activeLesson.badge + ": " : "") + focusText;
    } else {
      materialsTipEl.textContent = "Chọn một chuyên đề để Cú Phi tóm tắt trọng tâm và gợi ý ví dụ thực tiễn cho bạn.";
    }
  }
}

/**
 * Hiển thị thẻ Kết quả làm bài 2 cột (Linh vật động viên bên trái + Donut Chart Đúng/Sai/Bỏ qua bên phải)
 * @param {Object} options
 */
function renderTestResultHeroCard(options) {
  const opts = options || {};
  const hostEl = document.getElementById(opts.containerId || "");
  if (!hostEl) return;

  const total = Math.max(1, Number(opts.totalCount) || 1);
  const correct = Math.max(0, Math.min(total, Number(opts.correctCount) || 0));
  const wrong = Math.max(0, Math.min(total - correct, Number(opts.wrongCount) || 0));
  const skipped = Math.max(0, total - correct - wrong);
  const rawScore10 = Number(opts.score10);
  const score10 = Number.isFinite(rawScore10)
    ? Math.round(Math.max(0, Math.min(10, rawScore10)) * 10) / 10
    : Math.round((correct / total) * 100) / 10;

  const elapsedFormatted = formatDurationHHMMSS(opts.elapsedSec);
  const encouragementText = getResultEncouragementText(correct, total);
  const subtitleBadge = String(opts.subtitleBadge || "Kết quả đánh giá năng lực").trim();

  const radius = 72;
  const circumference = Number((2 * Math.PI * radius).toFixed(2));
  const lenCorrect = (correct / total) * circumference;
  const lenWrong = (wrong / total) * circumference;
  const lenSkipped = Math.max(0, circumference - lenCorrect - lenWrong);

  const segments = [];
  if (correct > 0) {
    segments.push({
      color: "#16A34A",
      len: Number(lenCorrect.toFixed(2)),
      offset: 0
    });
  }
  if (wrong > 0) {
    segments.push({
      color: "#EF4444",
      len: Number(lenWrong.toFixed(2)),
      offset: Number((-lenCorrect).toFixed(2))
    });
  }
  if (skipped > 0) {
    segments.push({
      color: "var(--donut-skipped-stroke, #E2E8F0)",
      len: Number(lenSkipped.toFixed(2)),
      offset: Number((-(lenCorrect + lenWrong)).toFixed(2))
    });
  }

  const arcsSvgHtml = segments.map(function (seg, idx) {
    return (
      '<circle class="result-donut-segment is-seg-' + (idx + 1) + '" cx="88" cy="88" r="' + radius + '"' +
        ' fill="none" stroke="' + seg.color + '" stroke-width="14" stroke-linecap="butt"' +
        ' stroke-dasharray="' + seg.len + ' ' + circumference + '"' +
        ' stroke-dashoffset="' + seg.offset + '"' +
        ' style="--arc-len:' + seg.len + ';--arc-circ:' + circumference + ';"' +
        ' transform="rotate(-90 88 88)"></circle>'
    );
  }).join("");

  const aiBtnLabel = String(opts.aiBtnLabel || "✨ AI phân tích & sửa từng bước");
  const detailBtnLabel = String(opts.detailBtnLabel || "📖 Xem giải thích chi tiết");

  hostEl.innerHTML =
    '<div class="test-result-hero-grid">' +
      '<div class="result-mascot-card">' +
        '<span class="result-mascot-badge">' + escapeHtml(subtitleBadge) + '</span>' +
        '<div class="result-mascot-svg-wrap">' + getCuPhiMascotSvg(176, true) + '</div>' +
        '<div class="result-cuphi-nameplate">🦉 Cú Phi • Bạn đồng hành Triết học</div>' +
        '<div class="result-mascot-message">' + escapeHtml(encouragementText) + '</div>' +
      '</div>' +
      '<div class="result-stats-card">' +
        '<div class="result-stats-header">' +
          '<h3 class="result-stats-title">Kết quả làm bài</h3>' +
          '<div class="result-stats-time-wrap">' +
            '<span>Thời gian làm bài</span>' +
            '<span class="result-stats-time-value">' + escapeHtml(elapsedFormatted) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="result-stats-center">' +
          '<div class="result-donut-wrap" role="img" aria-label="Biểu đồ tỷ lệ Đúng ' + correct + ', Sai ' + wrong + ', Bỏ qua ' + skipped + '">' +
            '<svg class="result-donut-svg" viewBox="0 0 176 176">' +
              '<circle cx="88" cy="88" r="' + radius + '" fill="none" stroke="var(--donut-track-stroke, #F1F5F9)" stroke-width="14"></circle>' +
              arcsSvgHtml +
            '</svg>' +
            '<div class="result-donut-center">' +
              '<span class="result-donut-ratio">' + correct + '/' + total + '</span>' +
              '<span class="result-donut-sub">câu đúng</span>' +
              '<span class="result-donut-score-badge">Điểm: ' + score10.toFixed(1) + ' / 10</span>' +
            '</div>' +
          '</div>' +
          '<div class="result-legend-list">' +
            '<div class="result-legend-row">' +
              '<span class="result-legend-label-wrap"><i class="result-legend-dot is-correct"></i> Đúng:</span>' +
              '<strong class="result-legend-count">' + correct + ' câu</strong>' +
            '</div>' +
            '<div class="result-legend-row">' +
              '<span class="result-legend-label-wrap"><i class="result-legend-dot is-wrong"></i> Sai:</span>' +
              '<strong class="result-legend-count">' + wrong + ' câu</strong>' +
            '</div>' +
            '<div class="result-legend-row">' +
              '<span class="result-legend-label-wrap"><i class="result-legend-dot is-skipped"></i> Bỏ qua:</span>' +
              '<strong class="result-legend-count">' + skipped + ' câu</strong>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="result-hero-actions">' +
          '<button type="button" class="result-pill-btn-ai" data-result-hero-action="ai-analyze">' + escapeHtml(aiBtnLabel) + '</button>' +
          '<button type="button" class="result-pill-btn-detail" data-result-hero-action="view-details">' + escapeHtml(detailBtnLabel) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  const aiBtn = hostEl.querySelector('[data-result-hero-action="ai-analyze"]');
  const detailBtn = hostEl.querySelector('[data-result-hero-action="view-details"]');
  if (aiBtn && typeof opts.onAiAnalyzeClick === "function") {
    aiBtn.addEventListener("click", opts.onAiAnalyzeClick);
  }
  if (detailBtn && typeof opts.onViewDetailsClick === "function") {
    detailBtn.addEventListener("click", opts.onViewDetailsClick);
  }
}

function buildStratifiedMockQuestions(targetCount) {
  const chapterBuckets = {
    chuong_1: [],
    chuong_2: [],
    chuong_3: []
  };

  (ALL_QUIZ_QUESTIONS || []).forEach(function (q) {
    const cId = extractChapterIdAutomatically(q);
    if (chapterBuckets[cId]) {
      chapterBuckets[cId].push(q);
    } else {
      chapterBuckets.chuong_2.push(q);
    }
  });

  const chapOrder = shuffleArrayCopy(["chuong_1", "chuong_2", "chuong_3"]);
  chapOrder.forEach(function (cId) {
    chapterBuckets[cId] = shuffleArrayCopy(chapterBuckets[cId]);
  });

  const baseQuota = Math.floor(targetCount / 3);
  let remainder = targetCount % 3;
  const picked = [];
  const pickedIds = new Set();

  chapOrder.forEach(function (cId) {
    const quota = baseQuota + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    const slice = chapterBuckets[cId].slice(0, quota);
    slice.forEach(function (q) {
      picked.push(q);
      pickedIds.add(q.id);
    });
  });

  if (picked.length < targetCount) {
    const leftovers = shuffleArrayCopy(
      (ALL_QUIZ_QUESTIONS || []).filter(function (q) { return !pickedIds.has(q.id); })
    );
    while (picked.length < targetCount && leftovers.length > 0) {
      picked.push(leftovers.shift());
    }
  }

  return shuffleArrayCopy(picked);
}

function getMockExamSessionDraftKey(uid) {
  return "triet_hoc_mock_draft_" + (uid || "guest");
}

function persistActiveMockExamToSession() {
  if (!activeStudentUser || !activeStudentUser.uid || !mockExamIsRunning) return;
  try {
    sessionStorage.setItem(
      getMockExamSessionDraftKey(activeStudentUser.uid),
      JSON.stringify({
        questionIds: mockExamQuestions.map(function (q) { return q.id; }),
        answers: mockExamAnswers,
        flags: mockExamFlags,
        startTimeMs: mockExamStartTimeMs,
        endTimeMs: mockExamEndTimeMs,
        selectedSize: mockExamSelectedSize,
        activeIdx: mockExamActiveIdx
      })
    );
  } catch (e) {}
}

function clearActiveMockExamSession() {
  if (!activeStudentUser || !activeStudentUser.uid) return;
  try {
    sessionStorage.removeItem(getMockExamSessionDraftKey(activeStudentUser.uid));
  } catch (e) {}
}

function setMockBottomDrawerOpen(isOpen) {
  const openFlag = Boolean(isOpen);
  const drawerEl = document.getElementById("mock-bottom-drawer");
  const backdropEl = document.getElementById("mock-drawer-backdrop");
  if (drawerEl) drawerEl.classList.toggle("is-open", openFlag);
  if (backdropEl) backdropEl.classList.toggle("is-open", openFlag);
  if (!openFlag) setNotificationPanelOpen(false);
}

function stopMockExamTimer() {
  if (mockExamTimerInterval) {
    clearInterval(mockExamTimerInterval);
    mockExamTimerInterval = null;
  }
}

function startMockExamCountdownTicker() {
  stopMockExamTimer();
  mockExamTimerInterval = setInterval(function () {
    const remain = Math.max(0, Math.round((mockExamEndTimeMs - Date.now()) / 1000));
    mockExamRemainingSec = remain;
    updateMockExamTimerDisplay();
    if (remain <= 0) {
      submitAndGradeMockExam(true);
    }
  }, 1000);
}

function updateMockExamTimerDisplay() {
  const timerEl = document.getElementById("mock-exam-timer");
  if (!timerEl) return;
  timerEl.textContent = "⏱️ " + formatSecondsMMSS(mockExamRemainingSec);
  timerEl.classList.toggle("is-danger", mockExamRemainingSec < 300);
}

function renderMockExamPalette() {
  const paletteEl = document.getElementById("mock-exam-palette-grid");
  const drawerPaletteEl = document.getElementById("mock-exam-drawer-palette-grid");
  const answeredEl = document.getElementById("mock-exam-answered-count");
  const flaggedEl = document.getElementById("mock-exam-flagged-count");

  const answeredCount = mockExamQuestions.filter(function (q) {
    return Boolean(mockExamAnswers[q.id]);
  }).length;
  const flaggedCount = mockExamQuestions.filter(function (q) {
    return Boolean(mockExamFlags[q.id]);
  }).length;

  if (answeredEl) {
    answeredEl.textContent = answeredCount + " / " + mockExamQuestions.length;
  }
  if (flaggedEl) {
    flaggedEl.textContent = String(flaggedCount);
  }

  const buttonsHtml = mockExamQuestions.map(function (q, idx) {
    const isAns = Boolean(mockExamAnswers[q.id]);
    const isFlag = Boolean(mockExamFlags[q.id]);
    const isCurr = idx === mockExamActiveIdx;
    return (
      '<button type="button" class="mock-palette-btn' +
      (isAns ? " is-answered" : "") +
      (isFlag ? " is-flagged" : "") +
      (isCurr ? " is-current" : "") +
      '" data-mock-jump-idx="' + idx + '">' +
        (idx + 1) +
      '</button>'
    );
  }).join("");

  if (paletteEl) paletteEl.innerHTML = buttonsHtml;
  if (drawerPaletteEl) drawerPaletteEl.innerHTML = buttonsHtml;
}

function renderMockExamQuestions() {
  const container = document.getElementById("mock-exam-questions-container");
  if (!container) return;

  container.innerHTML = mockExamQuestions.map(function (q, idx) {
    const chosen = mockExamAnswers[q.id] || null;
    const isFlagged = Boolean(mockExamFlags[q.id]);
    const optsHtml = (q.options || []).map(function (opt) {
      const isSelected = chosen === opt.key;
      return (
        '<button type="button" class="quiz-option-btn' + (isSelected ? " is-selected" : "") + '"' +
        ' data-mock-q-idx="' + idx + '"' +
        ' data-mock-q-id="' + escapeHtml(q.id) + '"' +
        ' data-mock-opt="' + escapeHtml(opt.key) + '">' +
          '<span class="quiz-option-key">' + escapeHtml(opt.key) + '</span>' +
          '<span class="quiz-option-content">' + escapeHtml(opt.text) + '</span>' +
        '</button>'
      );
    }).join("");

    return (
      '<article class="quiz-card" id="mock-q-card-' + idx + '">' +
        '<div class="quiz-card-meta">' +
          '<span class="quiz-question-number">Câu ' + String(idx + 1).padStart(2, "0") + " / " + mockExamQuestions.length + '</span>' +
          '<div class="mock-card-right-meta">' +
            '<span class="quiz-topic-tag">' + escapeHtml(q.chapter || "Triết học Mác - Lênin") + '</span>' +
            '<button type="button" class="mock-flag-btn' + (isFlagged ? " is-flagged" : "") + '" data-mock-flag-id="' + escapeHtml(q.id) + '" data-mock-flag-idx="' + idx + '">' +
              (isFlagged ? "🚩 Đã cắm cờ" : "🚩 Xem lại") +
            '</button>' +
          '</div>' +
        '</div>' +
        '<h3 class="quiz-question-title">' + escapeHtml(q.question || "") + '</h3>' +
        '<div class="quiz-options-grid" role="radiogroup">' + optsHtml + '</div>' +
      '</article>'
    );
  }).join("");

  renderMockExamPalette();
}

function startMockExamSession() {
  if (!ALL_QUIZ_QUESTIONS || ALL_QUIZ_QUESTIONS.length === 0) {
    showFriendlyBanner("Ngân hàng câu hỏi đang được tải, vui lòng thử lại sau giây lát.", "warning");
    return;
  }

  const targetCount = Math.min(mockExamSelectedSize, ALL_QUIZ_QUESTIONS.length);
  mockExamQuestions = buildStratifiedMockQuestions(targetCount);
  mockExamAnswers = {};
  mockExamFlags = {};
  mockExamDurationSec = 45 * 60;
  mockExamRemainingSec = mockExamDurationSec;
  mockExamIsRunning = true;
  mockExamStartTimeMs = Date.now();
  mockExamEndTimeMs = mockExamStartTimeMs + mockExamDurationSec * 1000;
  mockExamActiveIdx = 0;

  const setupView = document.getElementById("mock-exam-setup-view");
  const runningView = document.getElementById("mock-exam-running-view");
  const resultView = document.getElementById("mock-exam-result-view");

  if (setupView) setupView.style.display = "none";
  if (resultView) resultView.style.display = "none";
  if (runningView) runningView.style.display = "block";

  setMockBottomDrawerOpen(false);
  renderMockExamQuestions();
  updateMockExamTimerDisplay();
  persistActiveMockExamToSession();
  startMockExamCountdownTicker();
}

function tryRestoreMockExamFromSession(uid) {
  if (!uid || !ALL_QUIZ_QUESTIONS || ALL_QUIZ_QUESTIONS.length === 0) return false;
  try {
    const raw = sessionStorage.getItem(getMockExamSessionDraftKey(uid));
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || !Array.isArray(saved.questionIds) || !saved.endTimeMs) return false;

    const now = Date.now();
    const remainSec = Math.floor((Number(saved.endTimeMs) - now) / 1000);
    if (remainSec <= 2) {
      sessionStorage.removeItem(getMockExamSessionDraftKey(uid));
      return false;
    }

    const byId = {};
    ALL_QUIZ_QUESTIONS.forEach(function (q) { byId[q.id] = q; });
    const restoredQuestions = saved.questionIds.map(function (id) { return byId[id]; }).filter(Boolean);
    if (restoredQuestions.length === 0) return false;

    mockExamQuestions = restoredQuestions;
    mockExamAnswers = (saved.answers && typeof saved.answers === "object") ? saved.answers : {};
    mockExamFlags = (saved.flags && typeof saved.flags === "object") ? saved.flags : {};
    mockExamSelectedSize = Number(saved.selectedSize) || restoredQuestions.length;
    mockExamDurationSec = 45 * 60;
    mockExamStartTimeMs = Number(saved.startTimeMs) || (now - (mockExamDurationSec - remainSec) * 1000);
    mockExamEndTimeMs = Number(saved.endTimeMs);
    mockExamRemainingSec = remainSec;
    mockExamActiveIdx = Math.max(0, Math.min(restoredQuestions.length - 1, Number(saved.activeIdx) || 0));
    mockExamIsRunning = true;

    const setupView = document.getElementById("mock-exam-setup-view");
    const runningView = document.getElementById("mock-exam-running-view");
    const resultView = document.getElementById("mock-exam-result-view");

    if (setupView) setupView.style.display = "none";
    if (resultView) resultView.style.display = "none";
    if (runningView) runningView.style.display = "block";

    switchDashboardView("view-practice");
    switchPracticeMode("practice-pane-exam");
    renderMockExamQuestions();
    updateMockExamTimerDisplay();
    startMockExamCountdownTicker();

    showFriendlyBanner(
      "⏱️ Đã tự động khôi phục bài thi thử đang làm dở của bạn (còn " + formatSecondsMMSS(remainSec) + ").",
      "info",
      5000
    );
    return true;
  } catch (err) {
    console.warn("[Mock Exam Restore] Không thể khôi phục nháp phòng thi:", err);
    return false;
  }
}

function getMockExamHistoryStorageKey(uid) {
  return "triet_hoc_mock_exams_" + (uid || "guest");
}

function readLocalMockExamHistory(uid) {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(getMockExamHistoryStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function writeLocalMockExamHistory(uid, records) {
  if (!uid || !Array.isArray(records)) return;
  try {
    localStorage.setItem(getMockExamHistoryStorageKey(uid), JSON.stringify(records.slice(0, 10)));
  } catch (e) {}
}

let cachedMockExamHistoryRecords = [];
const mockExamAiState = {
  isLoading: false,
  report: null,
  summary: null,
  activeRecordId: ""
};

function findWeakestChapterNumberFromScores(chapterScores, chapterTotals) {
  const scores = chapterScores || {};
  const totals = chapterTotals || {};
  const ratios = [1, 2, 3].map(function (num) {
    const cid = getChapterIdByNum(num);
    const total = Math.max(1, Number(totals[cid]) || 1);
    const correct = Math.max(0, Number(scores[cid]) || 0);
    return { num: num, ratio: correct / total };
  }).sort(function (a, b) { return a.ratio - b.ratio; });
  return ratios[0].num;
}

function renderMockExamHistoryListUI(records) {
  const listEl = document.getElementById("mock-exam-history-list");
  if (!listEl) return;

  cachedMockExamHistoryRecords = Array.isArray(records) ? records.slice(0, 10) : [];
  renderAchievementBadges();

  if (cachedMockExamHistoryRecords.length === 0) {
    listEl.textContent = "Chưa có bài thi thử nào được lưu.";
    return;
  }

  listEl.innerHTML = cachedMockExamHistoryRecords.slice(0, 5).map(function (d, idx) {
    const totalQ = Math.max(1, Number(d.totalQuestions) || 1);
    const correctQ = Math.max(0, Number(d.correctCount) || 0);
    const scoreVal = Number(d.score10 || 0).toFixed(1);
    const dt = d.createdAtClientISO ? new Date(d.createdAtClientISO).toLocaleString("vi-VN") : "";
    const recId = d.examId || d.createdAtClientISO || String(idx);
    const hasAi = Boolean(d.aiFeedback && d.aiFeedback.overallEvaluation);

    return (
      '<div class="mock-history-item">' +
        '<div><strong>Đề ' + totalQ + ' câu</strong>' + (dt ? (" • " + escapeHtml(dt)) : "") + '</div>' +
        '<div class="mock-history-item-actions">' +
          '<div><strong style="color:var(--color-accent);">' + scoreVal + ' / 10</strong> (' +
            correctQ + "/" + totalQ + " đúng" +
            (d.durationText ? (" • " + escapeHtml(d.durationText)) : "") +
          ')</div>' +
          (hasAi
            ? '<button type="button" class="btn btn-secondary btn-sm mock-history-view-ai-btn" data-mock-history-id="' + escapeHtml(recId) + '">🦉 Xem nhận xét Cú Phi</button>'
            : '<span class="mock-history-no-ai-tag">Chưa có nhận xét AI</span>') +
        '</div>' +
      '</div>'
    );
  }).join("");
}

function openMockHistoryFeedbackViewer(historyId) {
  const viewerEl = document.getElementById("mock-history-feedback-viewer");
  const headingEl = document.getElementById("mock-history-feedback-heading");
  const bodyEl = document.getElementById("mock-history-feedback-body");
  if (!viewerEl || !bodyEl) return;

  const targetRec = cachedMockExamHistoryRecords.find(function (rec, idx) {
    const rid = rec.examId || rec.createdAtClientISO || String(idx);
    return rid === historyId;
  });
  if (!targetRec || !targetRec.aiFeedback) return;

  const totalQ = Math.max(1, Number(targetRec.totalQuestions) || 30);
  const scoreText = Number(targetRec.score10 || 0).toFixed(1);
  const dt = targetRec.createdAtClientISO ? new Date(targetRec.createdAtClientISO).toLocaleString("vi-VN") : "";
  if (headingEl) {
    headingEl.textContent = "🦉 Nhận xét Cú Phi • Đề " + totalQ + " câu (" + scoreText + "/10)" + (dt ? (" • " + dt) : "");
  }

  const weakestChapNum = targetRec.aiFeedback.weakestChapter
    ? Math.min(3, Math.max(1, Number(targetRec.aiFeedback.weakestChapter) || 1))
    : findWeakestChapterNumberFromScores(targetRec.chapterScores, targetRec.chapterTotals);

  bodyEl.innerHTML = buildCuPhiAssessmentReportHtml(targetRec.aiFeedback, {
    weakestChapNum: weakestChapNum,
    ctaAttrName: "data-mock-open-priority-chapter",
    headerTitle: "🦉 Đánh giá lại Bài Thi Thử từ Cú Phi",
    roadmapTitle: "🧭 3 việc Cú Phi khuyên bạn ôn ngay trước kỳ thi",
    ctaPrefix: "Ưu tiên củng cố Chương " + weakestChapNum + " trước khi bước vào phòng thi:",
    ctaButtonText: "📖 Mở Chương " + weakestChapNum + " để ôn ngay →"
  });

  viewerEl.style.display = "block";
  viewerEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function saveMockExamHistoryToFirestore(examRecord) {
  if (!activeStudentUser) return null;
  const uid = activeStudentUser.uid;
  const nowIso = new Date().toISOString();
  const examId = "exam_" + Date.now();
  const localEntry = Object.assign({}, examRecord, {
    uid: uid,
    examId: examId,
    createdAtClientISO: nowIso
  });

  const existingLocal = readLocalMockExamHistory(uid);
  const updatedLocal = [localEntry].concat(existingLocal).slice(0, 10);
  writeLocalMockExamHistory(uid, updatedLocal);
  renderMockExamHistoryListUI(updatedLocal);

  if (!db) return localEntry;
  try {
    const examDocRef = doc(db, "users", uid, "mock_exams", examId);
    await setDoc(
      examDocRef,
      Object.assign({}, localEntry, {
        createdAt: serverTimestamp()
      })
    );
  } catch (err) {
    console.error("[Mock Exam] Không thể lưu lịch sử thi thử lên Firestore (đã lưu dự phòng localStorage):", err);
  }
  return localEntry;
}

async function persistMockExamAiFeedbackToHistory(savedEntry, report, weakestChapNum) {
  if (!activeStudentUser || !savedEntry || !savedEntry.examId || !report) return;
  const uid = activeStudentUser.uid;

  const cleanList = function (arr, maxItems) {
    return (Array.isArray(arr) ? arr : [])
      .map(function (s) { return String(s || "").trim().slice(0, 400); })
      .filter(Boolean)
      .slice(0, maxItems);
  };

  const sanitizedFeedback = {
    rankTitle: String(report.rankTitle || "").trim().slice(0, 140),
    overallEvaluation: String(report.overallEvaluation || "").trim().slice(0, 1400),
    masteredStrengths: cleanList(report.masteredStrengths, 4),
    errorGapsAnalysis: cleanList(report.errorGapsAnalysis, 5),
    actionableRoadmap: cleanList(report.actionableRoadmap, 3),
    isFallback: Boolean(report.isFallback),
    weakestChapter: Math.min(3, Math.max(1, Number(weakestChapNum) || 1))
  };

  const existingLocal = readLocalMockExamHistory(uid);
  const updatedLocal = existingLocal.map(function (item) {
    if (item && item.examId === savedEntry.examId) {
      return Object.assign({}, item, { aiFeedback: sanitizedFeedback });
    }
    return item;
  });
  writeLocalMockExamHistory(uid, updatedLocal);
  renderMockExamHistoryListUI(updatedLocal);

  if (!db) return;
  try {
    const examDocRef = doc(db, "users", uid, "mock_exams", savedEntry.examId);
    await setDoc(
      examDocRef,
      {
        uid: uid,
        score10: savedEntry.score10,
        correctCount: savedEntry.correctCount,
        totalQuestions: savedEntry.totalQuestions,
        aiFeedback: sanitizedFeedback,
        aiUpdatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("[Mock Exam AI] Không thể đồng bộ nhận xét lên Firestore (đã lưu localStorage):", err);
  }
}

async function loadMockExamHistoryFromFirestore() {
  const listEl = document.getElementById("mock-exam-history-list");
  if (!listEl || !activeStudentUser) return;

  const uid = activeStudentUser.uid;
  const localRecords = readLocalMockExamHistory(uid);
  if (localRecords.length > 0) {
    renderMockExamHistoryListUI(localRecords);
  }

  if (!db) {
    renderMockExamHistoryListUI(localRecords);
    return;
  }

  try {
    const colRef = collection(db, "users", uid, "mock_exams");
    const q = query(colRef, orderBy("createdAtClientISO", "desc"), limit(10));
    const snap = await getDocs(q);

    const mergedByKey = {};
    localRecords.forEach(function (item) {
      if (!item) return;
      const k = item.examId || item.createdAtClientISO;
      if (k) mergedByKey[k] = item;
    });

    snap.forEach(function (docSnap) {
      const d = docSnap.data();
      if (!d) return;
      const k = d.examId || docSnap.id || d.createdAtClientISO;
      if (k) {
        mergedByKey[k] = Object.assign({ examId: docSnap.id }, d);
      }
    });

    const mergedList = Object.keys(mergedByKey)
      .map(function (k) { return mergedByKey[k]; })
      .sort(function (a, b) {
        return String(b.createdAtClientISO || "").localeCompare(String(a.createdAtClientISO || ""));
      })
      .slice(0, 10);

    writeLocalMockExamHistory(uid, mergedList);
    renderMockExamHistoryListUI(mergedList);
  } catch (err) {
    console.error("[Mock Exam] Lỗi đọc lịch sử thi thử từ Firestore (sử dụng localStorage):", err);
    renderMockExamHistoryListUI(localRecords);
  }
}

function renderMockExamReviewList() {
  const reviewContainer = document.getElementById("mock-exam-review-container");
  const btnAll = document.getElementById("mock-review-btn-all");
  const btnWrong = document.getElementById("mock-review-btn-wrong");
  if (!reviewContainer || !mockLastGradedSummary) return;

  const questionsList = mockLastGradedSummary.questions || [];
  const answersMap = mockLastGradedSummary.answers || {};

  const indexedItems = questionsList.map(function (q, idx) {
    const chosen = answersMap[q.id] || null;
    const isRight = chosen === q.correctAnswer;
    return { q: q, idx: idx, chosen: chosen, isRight: isRight };
  });

  const wrongItems = indexedItems.filter(function (entry) { return !entry.isRight; });

  if (btnAll) {
    btnAll.textContent = "Tất cả (" + indexedItems.length + " câu)";
    btnAll.className = mockReviewFilter === "all"
      ? "btn btn-primary btn-sm mock-review-filter-btn"
      : "btn btn-secondary btn-sm mock-review-filter-btn";
  }
  if (btnWrong) {
    btnWrong.textContent = "❌ Chỉ xem câu làm sai (" + wrongItems.length + " câu)";
    btnWrong.className = mockReviewFilter === "wrong"
      ? "btn btn-primary btn-sm mock-review-filter-btn"
      : "btn btn-secondary btn-sm mock-review-filter-btn";
  }

  const displayList = mockReviewFilter === "wrong" ? wrongItems : indexedItems;

  if (displayList.length === 0) {
    reviewContainer.innerHTML =
      '<div class="quiz-empty-state-card">' +
        '<div class="quiz-empty-state-icon" aria-hidden="true">🏆</div>' +
        '<h3 style="font-size:1.05rem;font-weight:700;color:var(--text-main);margin-bottom:0.35rem;">Xuất sắc! Bạn đã trả lời chính xác tuyệt đối 100% các câu hỏi</h3>' +
        '<p style="font-size:0.86rem;margin-bottom:0.9rem;">Không có câu làm sai nào trong bài thi thử này.</p>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-mock-review-action="show-all-review">Xem lại toàn bộ bài thi</button>' +
      '</div>';
    return;
  }

  reviewContainer.innerHTML = displayList.map(function (entry) {
    const q = entry.q;
    const idx = entry.idx;
    const chosen = entry.chosen;
    const isRight = entry.isRight;
    const cardClass = isRight ? " is-checked-correct" : " is-checked-wrong";

    const optsHtml = (q.options || []).map(function (opt) {
      let cls = "";
      if (opt.key === q.correctAnswer) {
        cls = " is-correct";
      } else if (opt.key === chosen && !isRight) {
        cls = " is-wrong";
      }
      return (
        '<button type="button" class="quiz-option-btn' + cls + '" disabled>' +
          '<span class="quiz-option-key">' + escapeHtml(opt.key) + '</span>' +
          '<span class="quiz-option-content">' + escapeHtml(opt.text) + '</span>' +
        '</button>'
      );
    }).join("");

    const breakdownItemsHtml = (q.options || []).map(function (opt) {
      const isOptCorrect = opt.key === q.correctAnswer;
      const itemClass = isOptCorrect ? "explain-correct" : "explain-wrong";
      const reasonText = (q.optionExplanations && q.optionExplanations[opt.key]) ? q.optionExplanations[opt.key] : "";
      if (!reasonText) return "";
      return '<div class="explanation-option-item ' + itemClass + '"><strong>Phương án ' + escapeHtml(opt.key) + ':</strong> ' + escapeHtml(reasonText) + '</div>';
    }).join("");

    const statusText = isRight
      ? '<span class="quiz-feedback-status status-correct">✓ Bạn đã chọn ' + escapeHtml(chosen || "") + ' — Chính xác!</span>'
      : '<span class="quiz-feedback-status status-wrong">✕ ' + (chosen ? ("Bạn đã chọn " + escapeHtml(chosen)) : "Bạn chưa chọn đáp án") + ' — Đáp án đúng là ' + escapeHtml(q.correctAnswer || "") + '</span>';

    const relatedLessonId = resolveQuestionTargetLessonId(q);
    const aiBoxId = "ai-explain-mock-" + q.id;
    const cacheKey = getExplainMistakeCacheKey(q.id, chosen);
    const cachedExplainHtml = aiMistakeExplanationsCache[cacheKey] || "";

    return (
      '<article class="quiz-card' + cardClass + '">' +
        '<div class="quiz-card-meta">' +
          '<span class="quiz-question-number">Câu ' + String(idx + 1).padStart(2, "0") + " • " + escapeHtml(q.chapter || "") + '</span>' +
          '<span class="quiz-topic-tag">' + escapeHtml(q.topic || "Ôn tập tổng hợp") + '</span>' +
        '</div>' +
        '<h3 class="quiz-question-title">' + escapeHtml(q.question || "") + '</h3>' +
        '<div class="quiz-options-grid">' + optsHtml + '</div>' +
        '<div class="quiz-action-bar">' + statusText + '</div>' +
        '<div class="quiz-explanation-panel is-visible">' +
          '<div class="explanation-header"><span>Giải thích lý thuyết chuẩn Giáo trình Bộ GD&amp;ĐT</span></div>' +
          '<p class="explanation-general-text">' + escapeHtml(q.generalExplanation || "") + '</p>' +
          '<div class="explanation-breakdown-list">' + breakdownItemsHtml + '</div>' +
          '<div class="quiz-context-actions">' +
            (!isRight
              ? '<button type="button" class="btn-ai-explain-mistake" data-mock-review-action="explain-mistake-ai" data-question-id="' + escapeHtml(q.id) + '" data-chosen-key="' + escapeHtml(chosen || "") + '">✨ AI bóc tách lỗi sai &amp; phương pháp luận</button>'
              : '') +
            '<button type="button" class="btn-open-lesson-ref" data-mock-review-action="open-related-lesson" data-lesson-id="' + escapeHtml(relatedLessonId) + '">📖 Mở lý thuyết chuyên đề này</button>' +
          '</div>' +
          '<div class="ai-mistake-explain-box' + (cachedExplainHtml ? " is-visible" : "") + '" id="' + escapeHtml(aiBoxId) + '">' + cachedExplainHtml + '</div>' +
        '</div>' +
      '</article>'
    );
  }).join("");
}

function renderMockExamChapterBars(summary) {
  const barsEl = document.getElementById("mock-exam-chapters-bars");
  if (!barsEl || !summary) return;
  const scores = summary.chapterScores || {};
  const totals = summary.chapterTotals || {};

  const chapCards = [
    { label: "Chương 1 • Nhập môn", correct: scores.chuong_1 || 0, total: totals.chuong_1 || 0 },
    { label: "Chương 2 • Duy vật biện chứng", correct: scores.chuong_2 || 0, total: totals.chuong_2 || 0 },
    { label: "Chương 3 • Duy vật lịch sử", correct: scores.chuong_3 || 0, total: totals.chuong_3 || 0 }
  ];

  barsEl.innerHTML = chapCards.map(function (c) {
    const pct = c.total > 0 ? Math.round((c.correct / c.total) * 100) : 0;
    const fillCls = "diag-chap-bar-fill" + (pct >= 67 ? "" : (pct >= 45 ? " is-mid" : " is-low"));
    return (
      '<div class="diag-chap-bar-card">' +
        '<div class="diag-chap-bar-head">' +
          '<span>' + c.label + '</span>' +
          '<span>' + c.correct + '/' + c.total + ' (' + pct + '%)</span>' +
        '</div>' +
        '<div class="diag-chap-bar-track"><div class="' + fillCls + '" style="width:' + pct + '%;"></div></div>' +
      '</div>'
    );
  }).join("");
}

function buildFallbackMockExamReport(summary) {
  const scores = summary.chapterScores || {};
  const totals = summary.chapterTotals || {};
  const c1 = scores.chuong_1 || 0;
  const t1 = Math.max(1, totals.chuong_1 || 1);
  const c2 = scores.chuong_2 || 0;
  const t2 = Math.max(1, totals.chuong_2 || 1);
  const c3 = scores.chuong_3 || 0;
  const t3 = Math.max(1, totals.chuong_3 || 1);
  const score10 = Number(summary.score10) || 0;

  let rankTitle = "📘 Đang tích lũy nền tảng thi cuối kỳ";
  if (score10 >= 8.0) {
    rankTitle = "🎓 Sẵn sàng chinh phục điểm A PHI1001";
  } else if (score10 >= 6.5) {
    rankTitle = "🧭 Nền tảng khá vững • Cần chốt vài điểm bẫy";
  } else if (score10 < 5.0) {
    rankTitle = "🌱 Cần tổng ôn trọng tâm cùng Cú Phi";
  }

  const overallEvaluation =
    "Cú Phi ghi nhận bạn đạt **" + score10.toFixed(1) + "/10 điểm** (" + summary.correctCount + "/" + summary.totalCount +
    " câu đúng trong " + summary.durationText + "). Tỷ lệ từng chương: Chương 1 đạt " + c1 + "/" + t1 +
    ", Chương 2 đạt " + c2 + "/" + t2 + " và Chương 3 đạt " + c3 + "/" + t3 + ". " +
    (score10 >= 8.0
      ? "Phong độ của bạn rất tốt — hãy rà soát nhanh số ít câu sai và chuyển sang luyện tự luận để khóa chặt điểm A!"
      : "Bạn hãy ưu tiên lấp ngay các chủ đề vừa sai bên dưới và mở lại Slide giáo trình để tăng điểm rõ rệt ở lần thi thử tiếp theo.");

  const topicCorrectMap = {};
  const topicWrongMap = {};
  (summary.questions || []).forEach(function (q) {
    const chosen = (summary.answers || {})[q.id] || "";
    const chapNum = getChapterNumber(extractChapterIdAutomatically(q));
    const topicLabel = "Chương " + chapNum + " (" + (q.topic || "Chủ đề trọng tâm") + ")";
    if (chosen && chosen === q.correctAnswer) {
      topicCorrectMap[topicLabel] = (topicCorrectMap[topicLabel] || 0) + 1;
    } else {
      topicWrongMap[topicLabel] = (topicWrongMap[topicLabel] || 0) + 1;
    }
  });

  const masteredStrengths = Object.keys(topicCorrectMap)
    .sort(function (a, b) { return topicCorrectMap[b] - topicCorrectMap[a]; })
    .slice(0, 4)
    .map(function (t) {
      return "Trả lời chắc chắn " + t + " (" + topicCorrectMap[t] + " câu đúng).";
    });
  if (masteredStrengths.length === 0) {
    masteredStrengths.push("Đã thử sức trọn vẹn cấu trúc đề thi tổng hợp " + summary.totalCount + " câu 3 chương.");
  }

  const errorGapsAnalysis = Object.keys(topicWrongMap)
    .sort(function (a, b) { return topicWrongMap[b] - topicWrongMap[a]; })
    .slice(0, 5)
    .map(function (t) {
      return "Cần rà lại khái niệm và bẫy đáp án ở " + t + " (" + topicWrongMap[t] + " câu sai/bỏ qua).";
    });
  if (errorGapsAnalysis.length === 0) {
    errorGapsAnalysis.push("Không ghi nhận câu sai nào trong đề thi thử này — hãy thử thêm Tự luận 66 câu và Vấn đáp Socratic!");
  }

  const ranked = [
    { num: 1, title: "Chương 1: Nhập môn & Vấn đề cơ bản", ratio: c1 / t1, c: c1, t: t1 },
    { num: 2, title: "Chương 2: Chủ nghĩa duy vật biện chứng", ratio: c2 / t2, c: c2, t: t2 },
    { num: 3, title: "Chương 3: Chủ nghĩa duy vật lịch sử", ratio: c3 / t3, c: c3, t: t3 }
  ].sort(function (a, b) { return a.ratio - b.ratio; });

  const actionableRoadmap = [
    "Việc 1: Ôn kỹ lại " + ranked[0].title + " (đang đạt " + ranked[0].c + "/" + ranked[0].t + " câu) trong mục Không gian học liệu.",
    "Việc 2: Bấm lọc '❌ Chỉ xem câu làm sai' ngay bên dưới và dùng nút '✨ AI bóc tách lỗi sai' cho các câu vừa mất điểm ở " + ranked[1].title + ".",
    "Việc 3: Dành 10 phút lật Flashcards 3D & luyện 2–3 đề Tự luận 66 câu của " + ranked[2].title + " trước khi thi thử lại."
  ];

  return {
    rankTitle: rankTitle,
    overallEvaluation: overallEvaluation,
    masteredStrengths: masteredStrengths,
    errorGapsAnalysis: errorGapsAnalysis,
    actionableRoadmap: actionableRoadmap,
    isFallback: true
  };
}

function renderMockExamAiReportBox() {
  const boxEl = document.getElementById("mock-exam-ai-report-container");
  if (!boxEl) return;

  if (mockExamAiState.isLoading) {
    boxEl.innerHTML =
      '<div class="diag-ai-loading-box">' +
        '<span class="diag-ai-report-avatar" aria-hidden="true">' + getCuPhiMascotSvg(36, false) + '</span>' +
        '<span>🦉 Cú Phi đang chấm phân tích chi tiết các câu đúng &amp; câu sai trong bài thi thử 45 phút cho bạn...</span>' +
      '</div>';
    return;
  }

  const report = mockExamAiState.report;
  if (!report) {
    boxEl.innerHTML = "";
    return;
  }

  const weakestChapNum = mockExamAiState.summary
    ? findWeakestChapterNumberFromScores(mockExamAiState.summary.chapterScores, mockExamAiState.summary.chapterTotals)
    : 1;

  boxEl.innerHTML = buildCuPhiAssessmentReportHtml(report, {
    weakestChapNum: weakestChapNum,
    ctaAttrName: "data-mock-open-priority-chapter",
    headerTitle: "🦉 Nhận xét & Đánh giá Bài Thi Thử từ Cú Phi",
    roadmapTitle: "🧭 3 việc Cú Phi khuyên bạn ôn ngay trước kỳ thi",
    ctaPrefix: "Ưu tiên củng cố Chương " + weakestChapNum + " để kéo điểm nhanh nhất trước ngày thi:",
    ctaButtonText: "📖 Mở ngay Chương " + weakestChapNum + " để ôn trước tiên →"
  });
}

async function fetchMockExamAiFeedback(summary, savedEntry) {
  mockExamAiState.isLoading = true;
  mockExamAiState.summary = summary;
  mockExamAiState.report = null;
  renderMockExamAiReportBox();

  try {
    const res = await callServerlessAiEndpoint({
      mode: "diagnostic_report",
      examType: "mock_exam",
      totalQuestions: summary.totalCount,
      totalCorrect: summary.correctCount,
      score10: summary.score10,
      durationText: summary.durationText,
      studentMajor: activeStudentMajor,
      chapterScores: summary.chapterScores,
      chapterTotals: summary.chapterTotals,
      correctQuestionIds: summary.correctQuestionIds,
      wrongItems: summary.wrongItems
    });

    if (res && res.report && res.report.rankTitle) {
      mockExamAiState.report = Object.assign({ isFallback: false }, res.report);
    } else {
      mockExamAiState.report = buildFallbackMockExamReport(summary);
    }
  } catch (err) {
    console.warn("[Mock Exam AI Feedback] Chuyển sang nhận xét dự phòng:", err && err.message ? err.message : err);
    mockExamAiState.report = buildFallbackMockExamReport(summary);
  } finally {
    mockExamAiState.isLoading = false;
    renderMockExamAiReportBox();
    if (mockExamAiState.report && mockExamAiState.report.rankTitle) {
      updateResultHeroRankBadge("mock-exam-hero-card-container", mockExamAiState.report.rankTitle);
    }
    const weakestChapNum = findWeakestChapterNumberFromScores(summary.chapterScores, summary.chapterTotals);
    await persistMockExamAiFeedbackToHistory(savedEntry, mockExamAiState.report, weakestChapNum);
  }
}

function openPriorityChapterFromMockExam(chapNum) {
  const safeChapNum = Math.min(3, Math.max(1, Number(chapNum) || 1));
  const targetChapId = getChapterIdByNum(safeChapNum);
  const targetLesson = getLessonKeys().find(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === targetChapId;
  }) || getFirstUnlockedIncompleteLesson(targetChapId);

  if (targetLesson) {
    attemptOpenLesson(targetLesson, { switchView: true });
  } else {
    switchDashboardView("view-materials");
  }
}

async function submitAndGradeMockExam(isAutoTimeout) {
  if (!mockExamIsRunning) return;

  if (!isAutoTimeout) {
    const answeredCount = mockExamQuestions.filter(function (q) {
      return Boolean(mockExamAnswers[q.id]);
    }).length;
    const unansweredCount = mockExamQuestions.length - answeredCount;
    if (unansweredCount > 0) {
      const confirmed = window.confirm(
        "Bạn còn " + unansweredCount + " / " + mockExamQuestions.length +
        " câu hỏi chưa chọn đáp án.\nBạn có chắc chắn muốn nộp bài và chấm điểm ngay bây giờ không?"
      );
      if (!confirmed) {
        return;
      }
    }
  }

  stopMockExamTimer();
  mockExamIsRunning = false;
  setMockBottomDrawerOpen(false);
  clearActiveMockExamSession();

  const elapsedSec = Math.max(1, Math.min(mockExamDurationSec, Math.round((Date.now() - mockExamStartTimeMs) / 1000)));
  const durationText = formatDurationVietnamese(elapsedSec);
  const totalCount = mockExamQuestions.length || 1;

  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const chapterScores = { chuong_1: 0, chuong_2: 0, chuong_3: 0 };
  const chapterTotals = { chuong_1: 0, chuong_2: 0, chuong_3: 0 };
  const correctQuestionIds = [];
  const wrongQuestionIds = [];
  const wrongItems = [];

  mockExamQuestions.forEach(function (q) {
    const chapId = extractChapterIdAutomatically(q);
    if (Object.prototype.hasOwnProperty.call(chapterTotals, chapId)) {
      chapterTotals[chapId] += 1;
    } else {
      chapterTotals.chuong_1 += 1;
    }

    const chosen = mockExamAnswers[q.id] || "";
    if (chosen && chosen === q.correctAnswer) {
      correctCount += 1;
      if (Object.prototype.hasOwnProperty.call(chapterScores, chapId)) {
        chapterScores[chapId] += 1;
      } else {
        chapterScores.chuong_1 += 1;
      }
      if (q && q.id) correctQuestionIds.push(q.id);
    } else {
      if (chosen) {
        wrongCount += 1;
      } else {
        skippedCount += 1;
      }
      if (q && q.id) {
        wrongQuestionIds.push(q.id);
        wrongItems.push({ id: q.id, chosenAnswer: chosen });
      }
    }
  });

  if (wrongQuestionIds.length > 0) {
    await recordMistakeQuestionIds(wrongQuestionIds);
  }

  const score10 = Math.round((correctCount / totalCount) * 100) / 10;
  playStudySfx(score10 >= 5.0 ? "correct" : "wrong");

  const runningView = document.getElementById("mock-exam-running-view");
  const resultView = document.getElementById("mock-exam-result-view");

  if (runningView) runningView.style.display = "none";
  if (resultView) resultView.style.display = "block";

  const mockSummary = {
    questions: mockExamQuestions.slice(),
    answers: Object.assign({}, mockExamAnswers),
    totalCount: totalCount,
    correctCount: correctCount,
    wrongCount: wrongCount,
    skippedCount: skippedCount,
    score10: score10,
    elapsedSec: elapsedSec,
    durationText: durationText,
    chapterScores: chapterScores,
    chapterTotals: chapterTotals,
    correctQuestionIds: correctQuestionIds,
    wrongItems: wrongItems
  };

  mockLastGradedSummary = {
    questions: mockSummary.questions,
    answers: mockSummary.answers
  };
  mockReviewFilter = "all";
  renderMockExamReviewList();
  renderMockExamChapterBars(mockSummary);

  renderTestResultHeroCard({
    containerId: "mock-exam-hero-card-container",
    correctCount: correctCount,
    wrongCount: wrongCount,
    skippedCount: skippedCount,
    totalCount: totalCount,
    score10: score10,
    elapsedSec: elapsedSec,
    subtitleBadge: "Thi thử tổng hợp • " + totalCount + " câu" + (isAutoTimeout ? " (Hết giờ)" : ""),
    onAiAnalyzeClick: function () {
      const aiReportEl = document.getElementById("mock-exam-ai-report-container");
      if (aiReportEl && aiReportEl.innerHTML.trim()) {
        aiReportEl.scrollIntoView({ behavior: "smooth", block: "start" });
        aiReportEl.classList.add("is-scroll-focus");
        setTimeout(function () {
          aiReportEl.classList.remove("is-scroll-focus");
        }, 1600);
        return;
      }
      const reviewContainer = document.getElementById("mock-exam-review-container");
      if (reviewContainer) {
        reviewContainer.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    onViewDetailsClick: function () {
      mockReviewFilter = "all";
      renderMockExamReviewList();
      const filterBar = document.getElementById("mock-review-filter-bar");
      if (filterBar) {
        filterBar.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  });

  const savedEntry = await saveMockExamHistoryToFirestore({
    score10: score10,
    correctCount: correctCount,
    totalQuestions: totalCount,
    elapsedSeconds: elapsedSec,
    durationText: durationText,
    chapterScores: chapterScores,
    chapterTotals: chapterTotals
  });

  await recordStudyActivityForStreak("quiz", totalCount);
  updateCuPhiSpeechBubble("exam_done", { forceShow: true, score10: score10 });
  showFriendlyBanner(
    "✓ Đã chấm điểm bài thi thử (" + score10.toFixed(1) + "/10)! Cú Phi đang hoàn tất nhận xét chi tiết cho bạn.",
    "success"
  );

  const mainCanvas = document.getElementById("edtech-main-canvas");
  if (mainCanvas) mainCanvas.scrollTop = 0;

  fetchMockExamAiFeedback(mockSummary, savedEntry);
}

function resetToMockExamSetup() {
  stopMockExamTimer();
  mockExamIsRunning = false;
  mockExamAiState.isLoading = false;
  mockExamAiState.report = null;
  mockExamAiState.summary = null;
  setMockBottomDrawerOpen(false);
  clearActiveMockExamSession();
  const setupView = document.getElementById("mock-exam-setup-view");
  const runningView = document.getElementById("mock-exam-running-view");
  const resultView = document.getElementById("mock-exam-result-view");
  const barsEl = document.getElementById("mock-exam-chapters-bars");
  const aiBoxEl = document.getElementById("mock-exam-ai-report-container");
  const histViewer = document.getElementById("mock-history-feedback-viewer");

  if (runningView) runningView.style.display = "none";
  if (resultView) resultView.style.display = "none";
  if (setupView) setupView.style.display = "block";
  if (barsEl) barsEl.innerHTML = "";
  if (aiBoxEl) aiBoxEl.innerHTML = "";
  if (histViewer) histViewer.style.display = "none";
  loadMockExamHistoryFromFirestore();
}


/* ============================================================================
   TÍNH NĂNG 3: NGÂN HÀNG "CÂU HAY LÀM SAI" (MISTAKE REVIEW)
   Lưu tại Firestore: users/{user.uid}/learning_data/mistakes + localStorage
   ============================================================================ */

function getMistakesStorageKey(uid) {
  return "triet_hoc_mistakes_" + (uid || "guest");
}

async function loadMistakeQuestionIdsForUser(uid) {
  mistakeQuestionIds = new Set();
  if (!uid) return;

  try {
    const raw = localStorage.getItem(getMistakesStorageKey(uid));
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach(function (id) { mistakeQuestionIds.add(id); });
      }
    }
  } catch (e) {}

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "mistakes");
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        if (data && Array.isArray(data.questionIds)) {
          mistakeQuestionIds = new Set(data.questionIds);
          try {
            localStorage.setItem(getMistakesStorageKey(uid), JSON.stringify(Array.from(mistakeQuestionIds)));
          } catch (e) {}
        }
      }
    }
  } catch (err) {
    console.error("[Mistake Review] Không thể tải danh sách câu sai từ Firestore:", err);
  }

  updateQuizFilterButtonsCount();
  renderCuPhiCompanionWidgets();
}

async function persistMistakeQuestionIds() {
  if (!activeStudentUser) return;
  const uid = activeStudentUser.uid;
  const arr = Array.from(mistakeQuestionIds);

  try {
    localStorage.setItem(getMistakesStorageKey(uid), JSON.stringify(arr));
  } catch (e) {}

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "mistakes");
      await setDoc(
        ref,
        {
          uid: uid,
          questionIds: arr,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.error("[Mistake Review] Không thể đồng bộ danh sách câu sai lên Firestore:", err);
  }
}

async function recordMistakeQuestionIds(idsList) {
  if (!Array.isArray(idsList) || idsList.length === 0) return;
  let changed = false;
  idsList.forEach(function (qId) {
    if (qId && !mistakeQuestionIds.has(qId)) {
      mistakeQuestionIds.add(qId);
      changed = true;
    }
  });
  updateQuizFilterButtonsCount();
  if (changed) {
    await persistMistakeQuestionIds();
  }
  renderCuPhiCompanionWidgets();
}

async function removeMistakeQuestionId(qId) {
  if (!qId || !mistakeQuestionIds.has(qId)) return;
  mistakeQuestionIds.delete(qId);
  updateQuizFilterButtonsCount();
  await persistMistakeQuestionIds();
  renderCuPhiCompanionWidgets();
}

/* ============================================================================
   TÍNH NĂNG 4A: GHI NHỚ TRANG ĐỌC DỞ (RESUME READING)
   Lưu tại Firestore: users/{user.uid}/learning_data/last_reading + localStorage
   ============================================================================ */

function getLastReadingStorageKey(uid) {
  return "triet_hoc_last_reading_" + (uid || "guest");
}

function renderResumeReadingBanner() {
  const bannerEl = document.getElementById("resume-reading-banner");
  const btnEl = document.getElementById("resume-reading-btn");
  const btnTextEl = document.getElementById("resume-reading-btn-text");
  const subEl = document.getElementById("resume-reading-subtext");
  if (!bannerEl || !btnEl) return;

  if (!lastReadingState || !lastReadingState.lessonId) {
    bannerEl.classList.remove("is-visible");
    return;
  }

  const badge = lastReadingState.chapterBadge || "Chuyên đề";
  const title = lastReadingState.lessonTitle || lastReadingState.lessonId;
  const page = Math.max(1, Number(lastReadingState.pdfPage) || 1);
  const isPdfTab = Boolean(lastReadingState.isPdfTab);
  const pdfSrc = normalizePdfSource(lastReadingState.pdfSource);

  let iconPrefix = "📖";
  let modeSuffix = "Tóm tắt lý thuyết";
  if (isPdfTab) {
    if (pdfSrc === "book") {
      iconPrefix = "📕";
      modeSuffix = "Giáo trình PDF trang " + page;
    } else {
      iconPrefix = "🖥️";
      modeSuffix = "Slide trang " + page;
    }
  }

  const fullBtnLabel = iconPrefix + " Tiếp tục đọc " + badge + " — " + title + " (" + modeSuffix + ")";
  (btnTextEl || btnEl).textContent = fullBtnLabel;
  btnEl.title = fullBtnLabel;
  btnEl.setAttribute("aria-label", fullBtnLabel);

  if (subEl && lastReadingState.updatedAtClientISO) {
    const dtStr = new Date(lastReadingState.updatedAtClientISO).toLocaleString("vi-VN");
    subEl.textContent = "Lần xem gần nhất: " + dtStr + " • Bấm để mở đúng loại học liệu và trang đang đọc dở.";
  }
  bannerEl.classList.add("is-visible");
}

async function loadLastReadingStateForUser(uid) {
  lastReadingState = null;
  if (!uid) return;

  try {
    const raw = localStorage.getItem(getLastReadingStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.lessonId) {
        lastReadingState = parsed;
      }
    }
  } catch (e) {}

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "last_reading");
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        if (data && data.lessonId) {
          lastReadingState = data;
          try {
            localStorage.setItem(getLastReadingStorageKey(uid), JSON.stringify(lastReadingState));
          } catch (e) {}
        }
      }
    }
  } catch (err) {
    console.error("[Resume Reading] Không thể tải vị trí đọc gần nhất:", err);
  }

  renderResumeReadingBanner();
}

function scheduleSaveLastReadingState(lessonId, pdfPage, isPdfTab, pdfSource) {
  if (!activeStudentUser || !lessonId) return;
  const lesson = LESSONS_DATA[lessonId] || {};
  const normalizedSource = normalizePdfSource(pdfSource || activePdfSource);
  const fallbackPage = normalizedSource === "book"
    ? (Number(lesson.bookStartPage) || 1)
    : (Number(lesson.slideStartPage) || 1);

  const payload = {
    lessonId: lessonId,
    lessonTitle: lesson.title || lessonId,
    chapterBadge: lesson.badge || "Chuyên đề",
    pdfPage: Math.max(1, Number(pdfPage) || fallbackPage),
    isPdfTab: Boolean(isPdfTab),
    pdfSource: normalizedSource,
    updatedAtClientISO: new Date().toISOString()
  };

  lastReadingState = payload;
  renderResumeReadingBanner();

  try {
    localStorage.setItem(getLastReadingStorageKey(activeStudentUser.uid), JSON.stringify(payload));
  } catch (e) {}

  if (lastReadingSaveTimer) {
    clearTimeout(lastReadingSaveTimer);
  }
  lastReadingSaveTimer = setTimeout(async function () {
    if (!activeStudentUser || !db) return;
    try {
      const ref = doc(db, "users", activeStudentUser.uid, "learning_data", "last_reading");
      await setDoc(
        ref,
        Object.assign({}, payload, {
          uid: activeStudentUser.uid,
          updatedAt: serverTimestamp()
        }),
        { merge: true }
      );
    } catch (err) {
      console.error("[Resume Reading] Không thể đồng bộ vị trí đọc lên Firestore:", err);
    }
  }, 500);
}

function handleResumeReadingClick() {
  if (!lastReadingState || !lastReadingState.lessonId) return;
  const targetLessonId = lastReadingState.lessonId;
  const targetPage = Math.max(1, Number(lastReadingState.pdfPage) || 1);
  const wasPdfTab = Boolean(lastReadingState.isPdfTab);
  const savedPdfSource = normalizePdfSource(lastReadingState.pdfSource);

  attemptOpenLesson(targetLessonId, {
    switchView: true,
    skipSlideRender: true,
    selectOptions: {
      targetSlidePage: targetPage,
      targetPdfSource: savedPdfSource,
      skipSaveReading: true
    },
    onAfterOpen: function () {
      if (wasPdfTab) {
        activateMaterialTab(savedPdfSource, {
          targetPage: targetPage,
          skipSaveReading: true
        });
      } else {
        activateMaterialTab("summary", { skipSaveReading: true });
      }
    }
  });
}

/* ============================================================================
   TÍNH NĂNG 4B: GHI CHÚ CÁ NHÂN THEO CHUYÊN ĐỀ (PERSONAL NOTES)
   Lưu tại Firestore: users/{user.uid}/notes/{lessonId} + localStorage
   ============================================================================ */

function getNoteStorageKey(uid, lessonId) {
  return "triet_hoc_note_" + (uid || "guest") + "_" + (lessonId || "");
}

function setNoteStatusMessage(text, mode) {
  const statusEl = document.getElementById("lesson-note-save-status");
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = "personal-notes-status" + (mode ? (" is-" + mode) : "");
}

async function loadPersonalNoteForLesson(lessonId) {
  const textareaEl = document.getElementById("lesson-personal-note-input");
  const badgeEl = document.getElementById("personal-note-lesson-badge");
  const lesson = LESSONS_DATA[lessonId] || {};

  if (badgeEl) {
    badgeEl.textContent = (lesson.badge ? (lesson.badge + " — ") : "") + (lesson.title || lessonId);
  }
  if (!textareaEl) return;

  if (!activeStudentUser || !lessonId) {
    textareaEl.value = "";
    setNoteStatusMessage("✓ Ghi chú tự động lưu theo từng chuyên đề", "saved");
    return;
  }

  const uid = activeStudentUser.uid;
  let localContent = "";
  if (Object.prototype.hasOwnProperty.call(notesCacheByLesson, lessonId)) {
    localContent = notesCacheByLesson[lessonId];
  } else {
    try {
      localContent = localStorage.getItem(getNoteStorageKey(uid, lessonId)) || "";
    } catch (e) {}
  }

  noteInputDirtyByLesson[lessonId] = false;
  if (!Object.prototype.hasOwnProperty.call(lastSavedNotesByLesson, lessonId)) {
    lastSavedNotesByLesson[lessonId] = localContent;
  }
  textareaEl.value = localContent;
  setNoteStatusMessage("✓ Ghi chú tự động lưu theo từng chuyên đề", "saved");

  try {
    if (db) {
      const ref = doc(db, "users", uid, "notes", lessonId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        const remoteContent = (data && typeof data.content === "string") ? data.content : "";
        notesCacheByLesson[lessonId] = remoteContent;
        lastSavedNotesByLesson[lessonId] = remoteContent;
        if (currentLessonId === lessonId && !noteInputDirtyByLesson[lessonId]) {
          textareaEl.value = remoteContent;
        }
        try {
          localStorage.setItem(getNoteStorageKey(uid, lessonId), remoteContent);
        } catch (e) {}
      } else {
        lastSavedNotesByLesson[lessonId] = localContent;
      }
    }
    if (!noteInputDirtyByLesson[lessonId]) {
      setNoteStatusMessage("✓ Ghi chú tự động lưu theo từng chuyên đề", "saved");
    }
  } catch (err) {
    console.error("[Personal Notes] Không thể tải ghi chú từ Firestore:", err);
    setNoteStatusMessage("✓ Ghi chú tự động lưu theo từng chuyên đề", "saved");
  }
}

async function savePersonalNoteForCurrentLesson(isManualClick) {
  const textareaEl = document.getElementById("lesson-personal-note-input");
  if (!textareaEl || !activeStudentUser || !currentLessonId) return;

  const uid = activeStudentUser.uid;
  const lessonId = currentLessonId;
  const lesson = LESSONS_DATA[lessonId] || {};
  const safeContent = String(textareaEl.value || "").slice(0, 20000);
  if (textareaEl.value !== safeContent) {
    textareaEl.value = safeContent;
  }

  const prevSaved = Object.prototype.hasOwnProperty.call(lastSavedNotesByLesson, lessonId)
    ? lastSavedNotesByLesson[lessonId]
    : "";

  if (safeContent === prevSaved && !noteInputDirtyByLesson[lessonId]) {
    if (isManualClick === true) {
      setNoteStatusMessage("✓ Nội dung ghi chú không thay đổi (đã đồng bộ trước đó).", "saved");
    }
    return;
  }

  if (safeContent === prevSaved) {
    noteInputDirtyByLesson[lessonId] = false;
    setNoteStatusMessage(
      isManualClick === true
        ? "✓ Nội dung ghi chú không thay đổi (đã đồng bộ trước đó)."
        : "✓ Ghi chú tự động lưu theo từng chuyên đề",
      "saved"
    );
    return;
  }

  notesCacheByLesson[lessonId] = safeContent;
  try {
    localStorage.setItem(getNoteStorageKey(uid, lessonId), safeContent);
  } catch (e) {}

  setNoteStatusMessage("⏳ Đang lưu ghi chú lên đám mây...", "saving");

  try {
    if (db) {
      const ref = doc(db, "users", uid, "notes", lessonId);
      await setDoc(
        ref,
        {
          uid: uid,
          lessonId: lessonId,
          lessonTitle: lesson.title || lessonId,
          content: safeContent,
          updatedAt: serverTimestamp(),
          updatedAtClientISO: new Date().toISOString()
        },
        { merge: true }
      );
      lastSavedNotesByLesson[lessonId] = safeContent;
      noteInputDirtyByLesson[lessonId] = false;
    }
    const timeStr = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setNoteStatusMessage("✓ Đã lưu ghi chú chuyên đề lúc " + timeStr, "saved");
  } catch (err) {
    console.error("[Personal Notes] Lỗi lưu ghi chú lên Firestore:", err);
    setNoteStatusMessage("✓ Đã lưu tạm trên trình duyệt (sẽ đồng bộ khi có mạng).", "saved");
  }
}

/* ---------- Sổ tay ghi chú tổng hợp 10 chuyên đề (Modal + Tìm kiếm + Xuất .txt) ---------- */
function getEffectiveNoteContentForLesson(lessonId) {
  if (!lessonId) return "";
  if (lessonId === currentLessonId && noteInputDirtyByLesson[lessonId]) {
    const liveTextarea = document.getElementById("lesson-personal-note-input");
    if (liveTextarea) {
      return String(liveTextarea.value || "");
    }
  }
  if (Object.prototype.hasOwnProperty.call(notesCacheByLesson, lessonId)) {
    return String(notesCacheByLesson[lessonId] || "");
  }
  if (activeStudentUser) {
    try {
      const localVal = localStorage.getItem(getNoteStorageKey(activeStudentUser.uid, lessonId)) || "";
      notesCacheByLesson[lessonId] = localVal;
      return localVal;
    } catch (e) {}
  }
  return "";
}

function hydrateLocalNotesForAllLessons() {
  if (!activeStudentUser) return;
  const uid = activeStudentUser.uid;
  getLessonKeys().forEach(function (lessonId) {
    if (!Object.prototype.hasOwnProperty.call(notesCacheByLesson, lessonId)) {
      try {
        notesCacheByLesson[lessonId] = localStorage.getItem(getNoteStorageKey(uid, lessonId)) || "";
      } catch (e) {
        notesCacheByLesson[lessonId] = "";
      }
    }
  });
}

async function syncAllPersonalNotesFromFirestore() {
  if (!activeStudentUser || masterNotebookState.isSyncingRemote) return;
  const uid = activeStudentUser.uid;
  const syncHintEl = document.getElementById("master-notebook-sync-hint");

  if (currentLessonId && noteInputDirtyByLesson[currentLessonId]) {
    await savePersonalNoteForCurrentLesson(false);
  }

  hydrateLocalNotesForAllLessons();
  if (!db) return;

  masterNotebookState.isSyncingRemote = true;
  if (syncHintEl) {
    syncHintEl.textContent = "⏳ Đang đồng bộ ghi chú 10 chuyên đề từ đám mây...";
  }

  try {
    const notesColRef = collection(db, "users", uid, "notes");
    const snap = await getDocs(notesColRef);
    snap.forEach(function (docSnap) {
      const lessonId = docSnap.id;
      const data = docSnap.data() || {};
      const remoteContent = typeof data.content === "string" ? data.content : "";
      if (data.updatedAtClientISO) {
        masterNotebookState.updatedAtByLesson[lessonId] = String(data.updatedAtClientISO);
      }
      if (!noteInputDirtyByLesson[lessonId]) {
        notesCacheByLesson[lessonId] = remoteContent;
        lastSavedNotesByLesson[lessonId] = remoteContent;
        try {
          localStorage.setItem(getNoteStorageKey(uid, lessonId), remoteContent);
        } catch (e) {}
      }
    });
    if (syncHintEl) {
      syncHintEl.textContent = "✓ Đã đồng bộ toàn bộ ghi chú từ bộ nhớ & tài khoản đám mây";
    }
  } catch (err) {
    console.error("[Master Notebook] Không thể tải danh sách ghi chú từ Firestore:", err);
    if (syncHintEl) {
      syncHintEl.textContent = "✓ Đang hiển thị ghi chú lưu trên thiết bị (sẽ đồng bộ khi có mạng)";
    }
  } finally {
    masterNotebookState.isSyncingRemote = false;
    renderMasterNotebookModalList();
  }
}

function renderMasterNotebookModalList() {
  const listEl = document.getElementById("master-notebook-list");
  const countPillEl = document.getElementById("master-notebook-count-pill");
  const filterAllBtn = document.getElementById("notebook-filter-all-btn");
  const filterFilledBtn = document.getElementById("notebook-filter-filled-btn");
  const clearBtn = document.getElementById("master-notebook-search-clear-btn");
  if (!listEl) return;

  const lessonKeys = getLessonKeys();
  const totalLessons = lessonKeys.length || 10;
  const rawQuery = String(masterNotebookState.searchQuery || "").trim();
  const qLower = rawQuery.toLowerCase();
  const qNorm = normalizeSearchText(rawQuery);

  if (clearBtn) {
    clearBtn.hidden = rawQuery.length === 0;
  }

  const allEntries = lessonKeys.map(function (lessonId, idx) {
    const lesson = LESSONS_DATA[lessonId] || {};
    const content = getEffectiveNoteContentForLesson(lessonId);
    const trimmedContent = content.trim();
    const hasNote = trimmedContent.length > 0;
    const badge = lesson.badge || ("Chuyên đề " + (idx + 1));
    const title = lesson.title || lessonId;
    const updatedIso = masterNotebookState.updatedAtByLesson[lessonId] || "";
    return {
      lessonId: lessonId,
      indexNum: idx + 1,
      badge: badge,
      title: title,
      content: content,
      trimmedContent: trimmedContent,
      hasNote: hasNote,
      updatedIso: updatedIso
    };
  });

  const filledCount = allEntries.filter(function (item) { return item.hasNote; }).length;

  if (countPillEl) {
    countPillEl.textContent = "Đã ghi chú: " + filledCount + " / " + totalLessons;
  }
  if (filterAllBtn) {
    filterAllBtn.textContent = "Tất cả (" + totalLessons + ")";
    filterAllBtn.classList.toggle("is-active", masterNotebookState.filterMode === "all");
  }
  if (filterFilledBtn) {
    filterFilledBtn.textContent = "Có ghi chú (" + filledCount + ")";
    filterFilledBtn.classList.toggle("is-active", masterNotebookState.filterMode === "filled");
  }

  const visibleEntries = allEntries.filter(function (item) {
    if (masterNotebookState.filterMode === "filled" && !item.hasNote) {
      return false;
    }
    if (!rawQuery) return true;
    const combinedLower = (item.badge + " " + item.title + " " + item.trimmedContent).toLowerCase();
    const combinedNorm = normalizeSearchText(combinedLower);
    return combinedLower.indexOf(qLower) !== -1 || (qNorm.length > 0 && combinedNorm.indexOf(qNorm) !== -1);
  });

  if (visibleEntries.length === 0) {
    const emptyMsg = rawQuery
      ? ('Không tìm thấy chuyên đề hoặc nội dung ghi chú nào khớp với "<strong>' + escapeHtml(rawQuery) + '</strong>".')
      : "Bạn chưa lưu ghi chú cá nhân nào. Hãy chọn tab \"Tất cả\" hoặc mở một chuyên đề bất kỳ để ghi lại ý chính!";
    listEl.innerHTML = '<div class="notebook-empty-state">' + emptyMsg + '</div>';
    return;
  }

  listEl.innerHTML = visibleEntries.map(function (item) {
    const titleHtml = rawQuery
      ? highlightSearchMatchSafe(item.title, rawQuery)
      : escapeHtml(item.title);
    const badgeHtml = rawQuery
      ? highlightSearchMatchSafe(item.badge, rawQuery)
      : escapeHtml(item.badge);

    if (!item.hasNote) {
      return (
        '<article class="notebook-entry-card is-empty-note" data-notebook-lesson="' + escapeHtml(item.lessonId) + '">' +
          '<div class="notebook-entry-head">' +
            '<div class="notebook-entry-title-wrap">' +
              '<span class="academic-badge">' + badgeHtml + '</span>' +
              '<span class="notebook-entry-title">' + titleHtml + '</span>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-notebook-jump-lesson="' + escapeHtml(item.lessonId) + '">' +
              '✎ Mở chuyên đề để ghi chú' +
            '</button>' +
          '</div>' +
        '</article>'
      );
    }

    const contentHtml = rawQuery
      ? highlightSearchMatchSafe(item.trimmedContent, rawQuery)
      : escapeHtml(item.trimmedContent);
    const wordCount = item.trimmedContent.split(/\s+/).filter(Boolean).length;
    const updatedLabel = item.updatedIso
      ? (" • Cập nhật: " + new Date(item.updatedIso).toLocaleString("vi-VN"))
      : "";

    return (
      '<article class="notebook-entry-card has-note" data-notebook-lesson="' + escapeHtml(item.lessonId) + '">' +
        '<div class="notebook-entry-head">' +
          '<div class="notebook-entry-title-wrap">' +
            '<span class="academic-badge">' + badgeHtml + '</span>' +
            '<h4 class="notebook-entry-title">' + titleHtml + '</h4>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-notebook-jump-lesson="' + escapeHtml(item.lessonId) + '">' +
            '✎ Mở chuyên đề để sửa' +
          '</button>' +
        '</div>' +
        '<div class="notebook-entry-content">' + contentHtml + '</div>' +
        '<div class="notebook-entry-meta">' +
          '<span>' + wordCount + ' từ • ' + item.trimmedContent.length + ' ký tự' + escapeHtml(updatedLabel) + '</span>' +
          '<span>Chuyên đề ' + item.indexNum + '/' + totalLessons + '</span>' +
        '</div>' +
      '</article>'
    );
  }).join("");
}

function openMasterNotebookModal() {
  hydrateLocalNotesForAllLessons();
  renderMasterNotebookModalList();
  openSupportModal("master-notebook-modal", "master-notebook-search-input");
  syncAllPersonalNotesFromFirestore();
}

function handleJumpToLessonNoteFromNotebook(lessonId) {
  if (!lessonId || !LESSONS_DATA[lessonId]) return;
  closeSupportModal(true);

  attemptOpenLesson(lessonId, {
    switchView: true,
    onAfterOpen: function () {
      setTimeout(function () {
        const notesCardEl = document.getElementById("personal-notes-card");
        const noteTextareaEl = document.getElementById("lesson-personal-note-input");
        if (notesCardEl) {
          notesCardEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        if (noteTextareaEl) {
          noteTextareaEl.focus({ preventScroll: true });
        }
      }, 90);
    }
  });
}

async function downloadAllPersonalNotesAsTxt() {
  if (currentLessonId && noteInputDirtyByLesson[currentLessonId]) {
    await savePersonalNoteForCurrentLesson(false);
  }
  hydrateLocalNotesForAllLessons();

  const lessonKeys = getLessonKeys();
  const totalLessons = lessonKeys.length || 10;
  const studentName = (activeStudentUser && (activeStudentUser.displayName || activeStudentUser.email)) || "Sinh viên";
  const studentEmail = (activeStudentUser && activeStudentUser.email) ? (" (" + activeStudentUser.email + ")") : "";
  const now = new Date();
  const exportedAt = now.toLocaleString("vi-VN");
  const dateSlug = getLocalDateYYYYMMDD(now);

  let filledCount = 0;
  const sections = lessonKeys.map(function (lessonId, idx) {
    const lesson = LESSONS_DATA[lessonId] || {};
    const badge = lesson.badge || ("Chuyên đề " + (idx + 1));
    const title = lesson.title || lessonId;
    const content = getEffectiveNoteContentForLesson(lessonId).trim();
    if (content.length > 0) filledCount += 1;

    return [
      "------------------------------------------------------------------------",
      "[" + (idx + 1) + "/" + totalLessons + "] " + badge + " — " + title,
      "------------------------------------------------------------------------",
      content.length > 0 ? content : "(Chưa có ghi chú cá nhân cho chuyên đề này)",
      ""
    ].join("\r\n");
  });

  const headerLines = [
    "========================================================================",
    "SỔ TAY GHI CHÚ HỌC TẬP — TRIẾT HỌC MÁC - LÊNIN (PHI1001)",
    "Học viên: " + studentName + studentEmail,
    "Chuyên ngành: " + (activeStudentMajor || "Chung (Tất cả ngành)"),
    "Thời gian xuất: " + exportedAt + " • Đã ghi chú: " + filledCount + "/" + totalLessons + " chuyên đề",
    "========================================================================",
    ""
  ].join("\r\n");

  const fullText = "\uFEFF" + headerLines + sections.join("\r\n");
  const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = "So_Tay_Ghi_Chu_PHI1001_" + dateSlug + ".txt";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(function () {
    URL.revokeObjectURL(blobUrl);
  }, 1000);

  showFriendlyBanner(
    "✓ Đã tải xuống Sổ tay ghi chú (.txt) gồm " + filledCount + "/" + totalLessons + " chuyên đề đã ghi chú!",
    "success",
    4500
  );
}


/* ============================================================================
   TÍNH NĂNG 5: THANH TÌM KIẾM NHANH KHÁI NIỆM (INSTANT SEARCH) TRÊN HEADER
   ============================================================================ */

function normalizeSearchText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function stripHtmlTags(htmlStr) {
  return String(htmlStr || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function buildGlobalSearchIndex() {
  const lessonEntries = getLessonKeys().map(function (key) {
    const item = LESSONS_DATA[key] || {};
    const combined = [
      item.title || "",
      item.summary || "",
      item.shortDesc || "",
      item.badge || "",
      stripHtmlTags(item.summaryHtml || "")
    ].join(" ");
    return {
      key: key,
      item: item,
      lowerText: combined.toLowerCase(),
      normText: normalizeSearchText(combined)
    };
  });

  const questionEntries = (ALL_QUIZ_QUESTIONS || []).map(function (q) {
    const combined = [
      q.question || "",
      q.generalExplanation || "",
      q.topic || "",
      q.chapter || ""
    ].join(" ");
    return {
      item: q,
      lowerText: combined.toLowerCase(),
      normText: normalizeSearchText(combined)
    };
  });

  const essayEntries = (ALL_ESSAY_QUESTIONS || []).map(function (eq) {
    const combined = [
      "câu " + (eq.number || ""),
      eq.id || "",
      eq.question || "",
      Array.isArray(eq.keywords) ? eq.keywords.join(" ") : "",
      getEssayChapterShortLabel(eq.chapter)
    ].join(" ");
    return {
      item: eq,
      lowerText: combined.toLowerCase(),
      normText: normalizeSearchText(combined)
    };
  });

  const flashcardEntries = (ALL_FLASHCARDS || []).map(function (fc) {
    const combined = [
      fc.front || "",
      fc.definition || "",
      fc.methodology || "",
      fc.chapter || ""
    ].join(" ");
    return {
      item: fc,
      lowerText: combined.toLowerCase(),
      normText: normalizeSearchText(combined)
    };
  });

  SEARCH_INDEX = {
    lessons: lessonEntries,
    questions: questionEntries,
    essays: essayEntries,
    flashcards: flashcardEntries
  };
}

function highlightSearchMatchSafe(rawText, rawQuery) {
  const str = String(rawText || "");
  const qNorm = normalizeSearchText(String(rawQuery || "").trim());
  if (!str || !qNorm) return escapeHtml(str);

  let normFull = "";
  const origOffsets = [];
  for (let i = 0; i < str.length; i++) {
    const piece = normalizeSearchText(str[i]);
    for (let k = 0; k < piece.length; k++) {
      normFull += piece[k];
      origOffsets.push(i);
    }
  }

  const matchIdx = normFull.indexOf(qNorm);
  if (matchIdx === -1) {
    return escapeHtml(str);
  }

  const endNormIdx = Math.min(origOffsets.length - 1, matchIdx + qNorm.length - 1);
  const origStart = origOffsets[matchIdx];
  const origEnd = origOffsets[endNormIdx] + 1;

  return (
    escapeHtml(str.slice(0, origStart)) +
    '<mark class="search-highlight-mark">' +
    escapeHtml(str.slice(origStart, origEnd)) +
    '</mark>' +
    escapeHtml(str.slice(origEnd))
  );
}

function syncSearchKeyboardHighlight() {
  const dropdownEl = document.getElementById("global-search-dropdown");
  if (!dropdownEl) return;
  const items = dropdownEl.querySelectorAll(".search-result-item");
  items.forEach(function (el, idx) {
    const isAct = idx === searchKeyboardActiveIdx;
    el.classList.toggle("is-kb-active", isAct);
    if (isAct && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  });
}

function closeGlobalSearchDropdown() {
  searchKeyboardActiveIdx = -1;
  const dropdownEl = document.getElementById("global-search-dropdown");
  if (dropdownEl) dropdownEl.classList.remove("is-open");
}

function performGlobalInstantSearch(rawQuery) {
  const dropdownEl = document.getElementById("global-search-dropdown");
  const clearBtn = document.getElementById("global-search-clear-btn");
  const kbdHint = document.getElementById("header-search-kbd-hint");
  if (!dropdownEl) return;

  const trimmed = String(rawQuery || "").trim();
  if (clearBtn) clearBtn.classList.toggle("is-visible", trimmed.length > 0);
  if (kbdHint) kbdHint.classList.toggle("is-hidden", trimmed.length > 0);

  if (trimmed.length === 0) {
    closeGlobalSearchDropdown();
    return;
  }

  const qLower = trimmed.toLowerCase();
  const qNorm = normalizeSearchText(trimmed);

  function matchesIndexEntry(entry) {
    return (
      entry.lowerText.indexOf(qLower) !== -1 ||
      (qNorm.length > 0 && entry.normText.indexOf(qNorm) !== -1)
    );
  }

  const matchedLessons = SEARCH_INDEX.lessons.filter(matchesIndexEntry).slice(0, 4);
  const matchedQuestions = SEARCH_INDEX.questions.filter(matchesIndexEntry).slice(0, 4);
  const matchedEssays = (SEARCH_INDEX.essays || []).filter(matchesIndexEntry).slice(0, 4);
  const matchedFlashcards = SEARCH_INDEX.flashcards.filter(matchesIndexEntry).slice(0, 4);

  const totalMatches =
    matchedLessons.length +
    matchedQuestions.length +
    matchedEssays.length +
    matchedFlashcards.length;
  searchKeyboardActiveIdx = -1;

  if (totalMatches === 0) {
    dropdownEl.innerHTML =
      '<div class="search-empty-msg">Không tìm thấy khái niệm, chuyên đề hay câu hỏi nào khớp với "<strong>' +
      escapeHtml(trimmed) + '</strong>".</div>';
    dropdownEl.classList.add("is-open");
    return;
  }

  const htmlParts = [];

  if (matchedLessons.length > 0) {
    htmlParts.push('<div class="search-group-header">📘 Chuyên đề &amp; Slide giáo trình (' + matchedLessons.length + ')</div>');
    matchedLessons.forEach(function (entry) {
      const key = entry.key;
      const item = entry.item || {};
      const startPg = Number(item.slideStartPage) || 1;
      const subRaw = (item.badge || "") + " • Slide trang " + startPg + " — " + (item.shortDesc || item.summary || "");
      htmlParts.push(
        '<button type="button" class="search-result-item" data-search-type="lesson" data-search-id="' + escapeHtml(key) + '">' +
          '<span class="search-result-title">' + highlightSearchMatchSafe(item.title || key, trimmed) + '</span>' +
          '<span class="search-result-sub">' + highlightSearchMatchSafe(subRaw, trimmed) + '</span>' +
        '</button>'
      );
    });
  }

  if (matchedQuestions.length > 0) {
    htmlParts.push('<div class="search-group-header">📝 Câu hỏi trắc nghiệm (' + matchedQuestions.length + ')</div>');
    matchedQuestions.forEach(function (entry) {
      const q = entry.item || {};
      const subRaw = (q.chapter || "") + " • " + (q.topic || "");
      htmlParts.push(
        '<button type="button" class="search-result-item" data-search-type="question" data-search-id="' + escapeHtml(q.id || "") + '">' +
          '<span class="search-result-title">' + highlightSearchMatchSafe(q.question || "", trimmed) + '</span>' +
          '<span class="search-result-sub">' + highlightSearchMatchSafe(subRaw, trimmed) + '</span>' +
        '</button>'
      );
    });
  }

  if (matchedEssays.length > 0) {
    htmlParts.push('<div class="search-group-header">✍️ Ngân hàng câu hỏi tự luận (' + matchedEssays.length + ')</div>');
    matchedEssays.forEach(function (entry) {
      const eq = entry.item || {};
      const chapLabel = getEssayChapterShortLabel(eq.chapter);
      const titleRaw = "Câu " + String(eq.number || "") + ": " + (eq.question || "");
      const subRaw = chapLabel + " • Từ khóa: " + (eq.keywords || []).slice(0, 4).join(", ");
      htmlParts.push(
        '<button type="button" class="search-result-item" data-search-type="essay" data-search-id="' + escapeHtml(eq.id || "") + '">' +
          '<span class="search-result-title">' + highlightSearchMatchSafe(titleRaw, trimmed) + '</span>' +
          '<span class="search-result-sub">' + highlightSearchMatchSafe(subRaw, trimmed) + '</span>' +
        '</button>'
      );
    });
  }

  if (matchedFlashcards.length > 0) {
    htmlParts.push('<div class="search-group-header">🃏 Thẻ ghi nhớ Flashcards (' + matchedFlashcards.length + ')</div>');
    matchedFlashcards.forEach(function (entry) {
      const fc = entry.item || {};
      const subRaw = (fc.chapter || "") + " — " + (fc.definition || "");
      htmlParts.push(
        '<button type="button" class="search-result-item" data-search-type="flashcard" data-search-id="' + escapeHtml(fc.id || "") + '">' +
          '<span class="search-result-title">' + highlightSearchMatchSafe(fc.front || "", trimmed) + '</span>' +
          '<span class="search-result-sub">' + highlightSearchMatchSafe(subRaw, trimmed) + '</span>' +
        '</button>'
      );
    });
  }

  dropdownEl.innerHTML = htmlParts.join("");
  dropdownEl.classList.add("is-open");
}

function handleGlobalSearchResultSelect(type, itemId) {
  closeGlobalSearchDropdown();

  if (type === "lesson") {
    const lesson = LESSONS_DATA[itemId];
    if (!lesson) return;
    const targetPage = Math.max(1, Number(lesson.slideStartPage) || 1);
    attemptOpenLesson(itemId, {
      switchView: true,
      skipSlideRender: true,
      selectOptions: { targetSlidePage: targetPage, targetPdfSource: "slide", skipSaveReading: true },
      onAfterOpen: function () {
        activateMaterialTab("slide", { targetPage: targetPage });
      }
    });
    return;
  }

  if (type === "question") {
    switchDashboardView("view-practice");
    switchPracticeMode("practice-pane-single");
    applyQuizChapterFilter("all");
    setTimeout(function () {
      const cardEl = document.getElementById("quiz-card-" + itemId);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
        cardEl.classList.add("is-search-highlight");
        setTimeout(function () {
          cardEl.classList.remove("is-search-highlight");
        }, 2200);
      }
    }, 80);
    return;
  }

  if (type === "essay") {
    switchDashboardView("view-practice");
    essayChapterFilter = "all";
    essaySearchQuery = "";
    const essaySearchEl = document.getElementById("essay-search-input");
    if (essaySearchEl) essaySearchEl.value = "";
    switchPracticeMode("practice-pane-essay");
    applyEssayFilterAndSearch(true);
    selectEssayQuestion(itemId, { scrollSidebarItem: true });
    return;
  }

  if (type === "flashcard") {
    switchDashboardView("view-practice");
    fcChapterFilter = "all";
    fcStatusFilter = "all";
    document.querySelectorAll(".fc-chap-filter-btn").forEach(function (b) {
      const isAll = b.getAttribute("data-fc-chapter") === "all";
      b.className = isAll ? "btn btn-primary btn-sm fc-chap-filter-btn" : "btn btn-secondary btn-sm fc-chap-filter-btn";
    });
    document.querySelectorAll(".fc-status-filter-btn").forEach(function (b) {
      const isAll = b.getAttribute("data-fc-status") === "all";
      b.className = isAll ? "btn btn-primary btn-sm fc-status-filter-btn" : "btn btn-secondary btn-sm fc-status-filter-btn";
    });
    switchPracticeMode("practice-pane-flashcards");
    const targetIdx = fcFilteredList.findIndex(function (fc) { return fc.id === itemId; });
    if (targetIdx !== -1) {
      fcCurrentIndex = targetIdx;
      fcIsFlipped = false;
      renderActiveFlashcard();
    }
  }
}

/* ============================================================================
   TÍNH NĂNG 6: CHUỖI NGÀY TỰ HỌC (STUDY STREAK) & MỤC TIÊU MỖI NGÀY
   Lưu tại Firestore: users/{user.uid}/learning_data/streak + localStorage
   ============================================================================ */

function getLocalDateYYYYMMDD(dateObj) {
  const d = dateObj || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function getYesterdayYYYYMMDD() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateYYYYMMDD(d);
}

function getStreakStorageKey(uid) {
  return "triet_hoc_streak_" + (uid || "guest");
}

function getScopedDailyActivityStorageKey(uid) {
  return DAILY_ACTIVITY_STORAGE_KEY + "_" + (uid || "guest");
}

function sanitizeDailyActivityMap(rawObj) {
  const clean = {};
  if (!rawObj || typeof rawObj !== "object") return clean;
  const dateKeyPattern = /^\d{4}-\d{2}-\d{2}$/;
  const validKeys = Object.keys(rawObj)
    .filter(function (k) {
      if (!dateKeyPattern.test(k)) return false;
      const num = Math.floor(Number(rawObj[k]) || 0);
      return num > 0;
    })
    .sort()
    .reverse()
    .slice(0, 1200);

  validKeys.forEach(function (k) {
    clean[k] = Math.floor(Number(rawObj[k]) || 0);
  });
  return clean;
}

function mergeDailyActivityMaps(mapA, mapB) {
  const merged = Object.assign({}, sanitizeDailyActivityMap(mapA));
  const cleanB = sanitizeDailyActivityMap(mapB);
  Object.keys(cleanB).forEach(function (dateKey) {
    merged[dateKey] = Math.max(Number(merged[dateKey]) || 0, cleanB[dateKey]);
  });
  return sanitizeDailyActivityMap(merged);
}

function readLocalDailyActivityMap(uid) {
  let result = {};
  if (uid) {
    try {
      const scopedRaw = localStorage.getItem(getScopedDailyActivityStorageKey(uid));
      if (scopedRaw) {
        result = sanitizeDailyActivityMap(JSON.parse(scopedRaw));
      }
    } catch (e) {}
  }

  try {
    const ownerUid = localStorage.getItem(DAILY_ACTIVITY_UID_KEY) || "";
    if (!uid || !ownerUid || ownerUid === uid) {
      const sharedRaw = localStorage.getItem(DAILY_ACTIVITY_STORAGE_KEY);
      if (sharedRaw) {
        result = mergeDailyActivityMaps(result, JSON.parse(sharedRaw));
      }
    }
  } catch (e) {}

  return result;
}

function writeLocalDailyActivityMap(uid, mapObj) {
  const cleanMap = sanitizeDailyActivityMap(mapObj);
  try {
    localStorage.setItem(DAILY_ACTIVITY_STORAGE_KEY, JSON.stringify(cleanMap));
    localStorage.setItem(DAILY_ACTIVITY_UID_KEY, uid || "");
    if (uid) {
      localStorage.setItem(getScopedDailyActivityStorageKey(uid), JSON.stringify(cleanMap));
    }
  } catch (e) {}
}

function getActivityHeatLevel(count) {
  const n = Math.max(0, Number(count) || 0);
  if (n <= 0) return 0;
  if (n <= 2) return 1;
  if (n <= 5) return 2;
  if (n <= 9) return 3;
  return 4;
}

function formatVietnameseActivityTooltip(year, monthIndex, dayNum, count) {
  const d = new Date(year, monthIndex, dayNum);
  const dayNames = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  return (
    dayNames[d.getDay()] +
    ", " +
    String(dayNum).padStart(2, "0") +
    "/" +
    String(monthIndex + 1).padStart(2, "0") +
    "/" +
    year +
    ": " +
    count +
    " hoạt động"
  );
}

function renderMonthlyActivityHeatmap() {
  const gridEl = document.getElementById("activity-calendar-grid");
  const summaryEl = document.getElementById("activity-month-summary");
  const monthLabelEl = document.getElementById("activity-current-month-label");
  const nextBtnEl = document.getElementById("activity-next-month-btn");
  const statTotalEl = document.getElementById("activity-stat-month-total");
  const statDaysEl = document.getElementById("activity-stat-active-days");
  const statBestEl = document.getElementById("activity-stat-best-day");
  const detailEl = document.getElementById("activity-selected-day-detail");

  const now = new Date();
  const todayStr = getLocalDateYYYYMMDD(now);
  const viewYear = Number(activityViewYear) || now.getFullYear();
  const viewMonth = (Number(activityViewMonth) >= 0 && Number(activityViewMonth) <= 11)
    ? Number(activityViewMonth)
    : now.getMonth();

  const monthStr = String(viewMonth + 1).padStart(2, "0") + "/" + viewYear;
  if (monthLabelEl) {
    monthLabelEl.textContent = "Tháng " + monthStr;
  }

  if (nextBtnEl) {
    const isAtOrAfterCurrentMonth =
      viewYear > now.getFullYear() ||
      (viewYear === now.getFullYear() && viewMonth >= now.getMonth());
    nextBtnEl.disabled = isAtOrAfterCurrentMonth;
  }

  const firstDayJs = new Date(viewYear, viewMonth, 1).getDay();
  const leadingEmpty = (firstDayJs + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
  const trailingEmpty = (7 - ((leadingEmpty + daysInMonth) % 7)) % 7;

  let monthTotal = 0;
  let activeDays = 0;
  let bestDayCount = 0;
  let selectedTooltipForBar = "";
  let todayTooltipForBar = "";
  const cellsHtml = [];

  for (let i = 0; i < leadingEmpty; i++) {
    const prevDayNum = prevMonthDays - leadingEmpty + 1 + i;
    cellsHtml.push(
      '<button type="button" class="activity-day-cell is-outside-month" aria-hidden="true" tabindex="-1" disabled>' +
        prevDayNum +
      '</button>'
    );
  }

  const ymPrefix = viewYear + "-" + String(viewMonth + 1).padStart(2, "0") + "-";
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = ymPrefix + String(day).padStart(2, "0");
    const count = Math.max(0, Number(dailyActivityMap[dateKey]) || 0);
    monthTotal += count;
    if (count > 0) activeDays += 1;
    if (count > bestDayCount) bestDayCount = count;

    const level = getActivityHeatLevel(count);
    const isToday = dateKey === todayStr;
    const isSelected = dateKey === activitySelectedDateKey;
    const tooltipText = formatVietnameseActivityTooltip(viewYear, viewMonth, day, count);
    const safeTooltip = escapeHtml(tooltipText);

    if (isSelected) selectedTooltipForBar = tooltipText;
    if (isToday) todayTooltipForBar = "Hôm nay — " + tooltipText;

    cellsHtml.push(
      '<button type="button" role="gridcell" class="activity-day-cell level-' + level +
        (isToday ? " is-today" : "") +
        (isSelected ? " is-selected" : "") +
        '" data-date-key="' + dateKey +
        '" data-tooltip="' + safeTooltip +
        '" title="' + safeTooltip +
        '" aria-label="' + safeTooltip + '">' +
        day +
      '</button>'
    );
  }

  for (let t = 1; t <= trailingEmpty; t++) {
    cellsHtml.push(
      '<button type="button" class="activity-day-cell is-outside-month" aria-hidden="true" tabindex="-1" disabled>' +
        t +
      '</button>'
    );
  }

  if (gridEl) gridEl.innerHTML = cellsHtml.join("");
  if (summaryEl) {
    summaryEl.textContent = monthTotal + " hoạt động học tập trong Tháng " + monthStr;
  }
  if (statTotalEl) statTotalEl.textContent = monthTotal + " hoạt động";
  if (statDaysEl) statDaysEl.textContent = activeDays + " ngày";
  if (statBestEl) statBestEl.textContent = bestDayCount + " hoạt động";

  if (detailEl) {
    if (selectedTooltipForBar) {
      detailEl.textContent = selectedTooltipForBar;
    } else if (todayTooltipForBar) {
      detailEl.textContent = todayTooltipForBar;
    } else {
      detailEl.textContent = "Di chuột hoặc chạm vào ô ngày để xem chi tiết số hoạt động học tập.";
    }
  }
  renderDailyCheckinStrip();
}

function getEffectiveStudyStreakDays() {
  const todayStr = getLocalDateYYYYMMDD();
  const yesterdayStr = getYesterdayYYYYMMDD();

  let stateStreak = Number(studyStreakState && studyStreakState.currentStreak) || 0;
  const lastDate = studyStreakState && studyStreakState.lastStudyDate
    ? String(studyStreakState.lastStudyDate).trim()
    : "";
  if (!lastDate || (lastDate !== todayStr && lastDate !== yesterdayStr)) {
    stateStreak = 0;
  }

  let calendarStreak = 0;
  if (dailyActivityMap && typeof dailyActivityMap === "object") {
    const anchorDate = new Date();
    const todayCount = Number(dailyActivityMap[todayStr]) || 0;
    if (todayCount <= 0) {
      anchorDate.setDate(anchorDate.getDate() - 1);
    }
    while (calendarStreak < 1200) {
      const key = getLocalDateYYYYMMDD(anchorDate);
      if ((Number(dailyActivityMap[key]) || 0) > 0) {
        calendarStreak += 1;
        anchorDate.setDate(anchorDate.getDate() - 1);
      } else {
        break;
      }
    }
  }

  return Math.max(stateStreak, calendarStreak);
}

function renderStudyStreakCard() {
  const headlineEl = document.getElementById("study-streak-headline");
  const badgeEl = document.getElementById("study-streak-status-badge");
  const barEl = document.getElementById("study-streak-progress-bar");
  const pctEl = document.getElementById("study-streak-progress-pct");

  const todayStr = getLocalDateYYYYMMDD();
  const displayStreak = getEffectiveStudyStreakDays();

  const isToday = studyStreakState.todayDate === todayStr;
  const lessonsToday = isToday ? (Number(studyStreakState.todayLessonsDone) || 0) : 0;
  const quizToday = isToday ? (Number(studyStreakState.todayQuizCount) || 0) : 0;
  const actionsToday = isToday ? (Number(studyStreakState.todayActions) || 0) : 0;

  // Mục tiêu mỗi ngày: 1 chuyên đề HOẶC 10 câu luyện tập (hoặc 10 lượt ôn tập)
  const lessonPct = Math.min(100, Math.round((lessonsToday / 1) * 100));
  const quizPct = Math.min(100, Math.round((Math.max(quizToday, actionsToday) / 10) * 100));
  const goalPct = Math.max(lessonPct, quizPct);
  const isGoalMet = goalPct >= 100;

  if (headlineEl) {
    headlineEl.textContent =
      "🔥 Chuỗi " + displayStreak + " ngày tự học liên tiếp • 🎯 Mục tiêu hôm nay: " +
      lessonsToday + "/1 chuyên đề (hoặc " + Math.max(quizToday, actionsToday) + "/10 câu luyện tập)";
  }

  if (badgeEl) {
    if (isGoalMet) {
      badgeEl.textContent = "✓ Đã hoàn thành mục tiêu hôm nay!";
      badgeEl.className = "study-streak-badge is-goal-met";
    } else if (actionsToday > 0) {
      badgeEl.textContent = "Đang duy trì phong độ tốt";
      badgeEl.className = "study-streak-badge";
    } else {
      badgeEl.textContent = "Bắt đầu phiên học hôm nay";
      badgeEl.className = "study-streak-badge";
    }
  }

  if (barEl) barEl.style.width = goalPct + "%";
  if (pctEl) pctEl.textContent = goalPct + "%";
  renderDailyCheckinStrip();
  renderAchievementBadges();
  syncSettingsStudentCardUI();
  renderCuPhiCompanionWidgets();
}

function hasCheckedInToday() {
  const todayStr = getLocalDateYYYYMMDD();
  const mapCount = (dailyActivityMap && typeof dailyActivityMap === "object")
    ? (Number(dailyActivityMap[todayStr]) || 0)
    : 0;
  const stateActions = (studyStreakState && studyStreakState.todayDate === todayStr)
    ? (Number(studyStreakState.todayActions) || 0)
    : 0;
  const lastIsToday = Boolean(studyStreakState && studyStreakState.lastStudyDate === todayStr);
  return mapCount >= 1 || stateActions >= 1 || lastIsToday;
}

function renderDailyCheckinStrip() {
  const monthEl = document.getElementById("checkin-cal-month");
  const dayEl = document.getElementById("checkin-cal-day");
  const weekdayEl = document.getElementById("checkin-cal-weekday");
  const stampEl = document.getElementById("checkin-ink-stamp");
  const descEl = document.getElementById("checkin-today-desc");
  const btnEl = document.getElementById("checkin-today-btn");
  const pillEl = document.getElementById("checkin-7day-pill");
  const lineFillEl = document.getElementById("checkin-7day-line-fill");
  const nodesWrapEl = document.getElementById("checkin-7day-nodes");

  const now = new Date();
  const todayStr = getLocalDateYYYYMMDD(now);
  const weekdayNames = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

  if (monthEl) {
    monthEl.textContent = "THÁNG " + String(now.getMonth() + 1).padStart(2, "0");
  }
  if (dayEl) {
    dayEl.textContent = String(now.getDate()).padStart(2, "0");
  }
  if (weekdayEl) {
    weekdayEl.textContent = weekdayNames[now.getDay()];
  }

  const isCheckedIn = hasCheckedInToday();
  // Dùng chung đúng 1 hàm tính Streak duy nhất trên toàn app: getEffectiveStudyStreakDays()
  const streakDays = getEffectiveStudyStreakDays();
  const reachedMilestones = Math.min(7, Math.max(0, streakDays));

  if (stampEl) {
    stampEl.classList.toggle("is-stamped", isCheckedIn);
    stampEl.textContent = "ĐÃ ĐIỂM DANH";
    stampEl.setAttribute(
      "aria-label",
      isCheckedIn ? "Trạng thái hôm nay: Đã điểm danh" : "Trạng thái hôm nay: Chưa điểm danh"
    );
  }

  if (descEl) {
    if (isCheckedIn) {
      const todayCount = Math.max(
        1,
        Number(dailyActivityMap && dailyActivityMap[todayStr]) || 0,
        (studyStreakState && studyStreakState.todayDate === todayStr) ? (Number(studyStreakState.todayActions) || 0) : 0
      );
      descEl.textContent = "Đã đóng dấu chuyên cần hôm nay (" + todayCount + " hoạt động học tập được ghi nhận).";
    } else {
      descEl.textContent = "Hoàn thành ≥ 1 hoạt động học tập hoặc bấm nút bên dưới để đóng dấu chuyên cần.";
    }
  }

  if (btnEl) {
    if (isCheckedIn) {
      btnEl.disabled = true;
      btnEl.className = "btn btn-sm checkin-action-btn is-checked-in";
      btnEl.textContent = "✓ Đã điểm danh hôm nay";
    } else {
      btnEl.disabled = false;
      btnEl.className = "btn btn-primary btn-sm checkin-action-btn";
      btnEl.textContent = "✓ Điểm danh hôm nay";
    }
  }

  if (pillEl) {
    if (streakDays >= 7) {
      pillEl.textContent = "7 / 7 mốc • Chuỗi " + streakDays + " ngày 🔥";
      pillEl.className = "checkin-7day-pill is-complete";
    } else {
      pillEl.textContent = reachedMilestones + " / 7 ngày";
      pillEl.className = "checkin-7day-pill";
    }
  }

  if (lineFillEl) {
    const linePct = reachedMilestones <= 1
      ? 0
      : Math.min(100, Math.round(((reachedMilestones - 1) / 6) * 100));
    lineFillEl.style.width = linePct + "%";
  }

  if (nodesWrapEl) {
    nodesWrapEl.querySelectorAll("[data-streak-milestone]").forEach(function (nodeEl) {
      const milestoneNum = Number(nodeEl.getAttribute("data-streak-milestone")) || 0;
      const isReached = milestoneNum > 0 && milestoneNum <= reachedMilestones;
      const isNextTarget = !isCheckedIn && milestoneNum === reachedMilestones + 1 && reachedMilestones < 7;
      nodeEl.classList.toggle("is-reached", isReached);
      nodeEl.classList.toggle("is-next-target", isNextTarget);
    });
  }
}

async function handleManualDailyCheckIn() {
  if (!activeStudentUser) return;
  if (hasCheckedInToday()) {
    renderDailyCheckinStrip();
    showFriendlyBanner("✓ Hôm nay bạn đã đóng dấu điểm danh rồi!", "info", 3500);
    return;
  }

  const btnEl = document.getElementById("checkin-today-btn");
  if (btnEl) btnEl.disabled = true;

  playStudySfx("correct");
  await recordStudyActivityForStreak("checkin", 1);
  renderDailyCheckinStrip();
  renderAchievementBadges();

  const currentStreak = getEffectiveStudyStreakDays();
  showFriendlyBanner(
    "✓ Đã đóng dấu điểm danh hôm nay! Chuỗi tự học hiện tại: " + currentStreak + " ngày liên tiếp.",
    "success",
    4500
  );
}

async function loadStudyStreakForUser(uid) {
  const todayStr = getLocalDateYYYYMMDD();
  studyStreakState = {
    currentStreak: 0,
    lastStudyDate: "",
    todayDate: todayStr,
    todayActions: 0,
    todayLessonsDone: 0,
    todayQuizCount: 0
  };
  dailyActivityMap = readLocalDailyActivityMap(uid);

  if (!uid) {
    renderStudyStreakCard();
    renderMonthlyActivityHeatmap();
    return;
  }

  try {
    const raw = localStorage.getItem(getStreakStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        studyStreakState = Object.assign({}, studyStreakState, parsed);
      }
    }
  } catch (e) {}

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "streak");
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        if (data && typeof data === "object") {
          studyStreakState = Object.assign({}, studyStreakState, {
            currentStreak: Number(data.currentStreak) || 0,
            lastStudyDate: data.lastStudyDate || "",
            todayDate: data.todayDate || todayStr,
            todayActions: Number(data.todayActions) || 0,
            todayLessonsDone: Number(data.todayLessonsDone) || 0,
            todayQuizCount: Number(data.todayQuizCount) || 0
          });
          if (data.dailyActivityMap && typeof data.dailyActivityMap === "object") {
            dailyActivityMap = mergeDailyActivityMaps(dailyActivityMap, data.dailyActivityMap);
          }
          try {
            localStorage.setItem(getStreakStorageKey(uid), JSON.stringify(studyStreakState));
          } catch (e) {}
        }
      }
    }
  } catch (err) {
    console.error("[Study Streak] Không thể tải chuỗi ngày tự học từ Firestore:", err);
  }

  if (
    studyStreakState.todayDate &&
    Number(studyStreakState.todayActions) > 0 &&
    !dailyActivityMap[studyStreakState.todayDate]
  ) {
    dailyActivityMap[studyStreakState.todayDate] = Math.max(1, Number(studyStreakState.todayActions) || 0);
  }
  dailyActivityMap = sanitizeDailyActivityMap(dailyActivityMap);
  writeLocalDailyActivityMap(uid, dailyActivityMap);

  renderStudyStreakCard();
  renderMonthlyActivityHeatmap();
}

/**
 * Ghi nhận 1 hoạt động học tập (hoàn thành chuyên đề, làm trắc nghiệm/thi thử, ôn Flashcards)
 * @param {"lesson"|"quiz"|"flashcard"|"essay"} activityType
 * @param {number} amount
 */
async function recordStudyActivityForStreak(activityType, amount) {
  if (!activeStudentUser) return;
  const uid = activeStudentUser.uid;
  const todayStr = getLocalDateYYYYMMDD();
  const yesterdayStr = getYesterdayYYYYMMDD();
  const inc = Math.max(1, Number(amount) || 1);

  const effectiveBefore = getEffectiveStudyStreakDays();
  if (studyStreakState.lastStudyDate === todayStr) {
    studyStreakState.currentStreak = Math.max(1, Number(studyStreakState.currentStreak) || 1, effectiveBefore);
  } else if (studyStreakState.lastStudyDate === yesterdayStr) {
    studyStreakState.currentStreak = Math.max(1, Number(studyStreakState.currentStreak) || 0, effectiveBefore) + 1;
  } else {
    studyStreakState.currentStreak = 1;
  }

  if (studyStreakState.todayDate !== todayStr) {
    studyStreakState.todayDate = todayStr;
    studyStreakState.todayActions = 0;
    studyStreakState.todayLessonsDone = 0;
    studyStreakState.todayQuizCount = 0;
  }

  studyStreakState.lastStudyDate = todayStr;
  studyStreakState.todayActions = (Number(studyStreakState.todayActions) || 0) + inc;

  if (activityType === "lesson") {
    studyStreakState.todayLessonsDone = (Number(studyStreakState.todayLessonsDone) || 0) + inc;
  } else if (activityType === "quiz") {
    studyStreakState.todayQuizCount = (Number(studyStreakState.todayQuizCount) || 0) + inc;
  }

  dailyActivityMap[todayStr] = (Number(dailyActivityMap[todayStr]) || 0) + 1;
  dailyActivityMap = sanitizeDailyActivityMap(dailyActivityMap);

  renderStudyStreakCard();
  renderMonthlyActivityHeatmap();

  try {
    localStorage.setItem(getStreakStorageKey(uid), JSON.stringify(studyStreakState));
  } catch (e) {}
  writeLocalDailyActivityMap(uid, dailyActivityMap);

  try {
    if (db) {
      const ref = doc(db, "users", uid, "learning_data", "streak");
      await setDoc(
        ref,
        {
          uid: uid,
          currentStreak: studyStreakState.currentStreak,
          lastStudyDate: studyStreakState.lastStudyDate,
          todayDate: studyStreakState.todayDate,
          todayActions: studyStreakState.todayActions,
          todayLessonsDone: studyStreakState.todayLessonsDone,
          todayQuizCount: studyStreakState.todayQuizCount,
          dailyActivityMap: dailyActivityMap,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.error("[Study Streak] Không thể đồng bộ chuỗi ngày tự học lên Firestore:", err);
  }
}

/* ============================================================================
   TÍNH NĂNG 7: CHUYÊN NGÀNH, TRỢ GIẢNG AI THEO CHUYÊN ĐỀ & GHIM VÀO GHI CHÚ
   ============================================================================ */

function getMissingKeywordsStorageKey(uid) {
  return "triet_hoc_missing_kw_" + (uid || "guest");
}

function loadMissingKeywordsForUser(uid) {
  essayMissingKeywordsHistory = [];
  if (!uid) return;
  try {
    const raw = localStorage.getItem(getMissingKeywordsStorageKey(uid));
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        essayMissingKeywordsHistory = arr.map(function (k) { return String(k || "").trim(); }).filter(Boolean).slice(-20);
      }
    }
  } catch (e) {}
}

function recordMissingKeywordsForAdaptiveDrill(keywordsArr) {
  if (!Array.isArray(keywordsArr) || keywordsArr.length === 0) return;
  const merged = essayMissingKeywordsHistory.slice();
  keywordsArr.forEach(function (kw) {
    const clean = String(kw || "").trim();
    if (clean && !merged.includes(clean)) {
      merged.push(clean);
    }
  });
  essayMissingKeywordsHistory = merged.slice(-20);
  if (activeStudentUser && activeStudentUser.uid) {
    try {
      localStorage.setItem(
        getMissingKeywordsStorageKey(activeStudentUser.uid),
        JSON.stringify(essayMissingKeywordsHistory)
      );
    } catch (e) {}
  }
}

function getStudentMajorStorageKey(uid) {
  return "triet_hoc_student_major_" + (uid || "guest");
}

function syncMajorSelectorsUI(majorValue) {
  const safeVal = String(majorValue || "Chung (Tất cả ngành)").trim() || "Chung (Tất cả ngành)";
  const headerSelect = document.getElementById("student-major-select");
  const tutorSelect = document.getElementById("ai-tutor-major-select");
  const companionSelect = document.getElementById("companion-major-select");

  [headerSelect, tutorSelect, companionSelect].forEach(function (sel) {
    if (!sel) return;
    const hasOpt = Array.from(sel.options).some(function (opt) { return opt.value === safeVal; });
    sel.value = hasOpt ? safeVal : "Chung (Tất cả ngành)";
  });
  syncSettingsStudentCardUI();
}

async function loadStudentMajorForUser(uid) {
  activeStudentMajor = "Chung (Tất cả ngành)";
  if (!uid) {
    syncMajorSelectorsUI(activeStudentMajor);
    return;
  }

  try {
    const localMajor = localStorage.getItem(getStudentMajorStorageKey(uid));
    if (localMajor && localMajor.trim()) {
      activeStudentMajor = localMajor.trim();
    }
  } catch (e) {}

  syncMajorSelectorsUI(activeStudentMajor);

  try {
    const profile = await fetchStudentProfile(uid);
    if (profile && typeof profile.major === "string" && profile.major.trim()) {
      activeStudentMajor = profile.major.trim();
      try {
        localStorage.setItem(getStudentMajorStorageKey(uid), activeStudentMajor);
      } catch (e) {}
      syncMajorSelectorsUI(activeStudentMajor);
    }
  } catch (err) {
    console.warn("[Major Profile] Không thể tải chuyên ngành từ Firestore:", err);
  }
}

async function handleStudentMajorChange(newMajor) {
  const cleanMajor = String(newMajor || "Chung (Tất cả ngành)").trim() || "Chung (Tất cả ngành)";
  activeStudentMajor = cleanMajor;
  syncMajorSelectorsUI(cleanMajor);
  aiMistakeExplanationsCache = {};

  if (activeStudentUser && activeStudentUser.uid) {
    try {
      localStorage.setItem(getStudentMajorStorageKey(activeStudentUser.uid), cleanMajor);
    } catch (e) {}
    await saveStudentMajorToFirestore(activeStudentUser.uid, cleanMajor);
  }

  if (socraticVivaState.isOpen) {
    updateSocraticVivaMetaLabel();
  }

  const labelMsg = cleanMajor === "Chung (Tất cả ngành)"
    ? "Đã chuyển ví dụ AI về chế độ chung (tất cả ngành)."
    : ("🎓 Đã chọn chuyên ngành: " + cleanMajor + " — AI sẽ liên hệ thực tiễn sát ngành học của bạn.");
  showFriendlyBanner(labelMsg, "info", 3500);
}

function getActiveTutorLessonId() {
  const keys = getLessonKeys();
  if (aiTutorState.activeContextId === FREE_CHAT_CONTEXT_ID) {
    return FREE_CHAT_CONTEXT_ID;
  }
  if (aiTutorState.activeContextId && LESSONS_DATA[aiTutorState.activeContextId]) {
    return aiTutorState.activeContextId;
  }
  return (currentLessonId && LESSONS_DATA[currentLessonId]) ? currentLessonId : (keys[0] || "ch1-bai1");
}

function getAiChatStorageKey(uid, lessonId) {
  return "triet_hoc_ai_chat_" + (uid || "guest") + "_" + (lessonId || "ch1-bai1");
}

function readLocalAiChatHistory(uid, lessonId) {
  if (!uid || !lessonId) return [];
  try {
    const raw = localStorage.getItem(getAiChatStorageKey(uid, lessonId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(function (m) { return m && typeof m.text === "string" && m.text.trim(); }).slice(-30)
      : [];
  } catch (e) {
    return [];
  }
}

function writeLocalAiChatHistory(uid, lessonId, messages) {
  if (!uid || !lessonId) return;
  try {
    localStorage.setItem(
      getAiChatStorageKey(uid, lessonId),
      JSON.stringify((Array.isArray(messages) ? messages : []).slice(-30))
    );
  } catch (e) {}
}

function getTutorHistoryForLesson(lessonId) {
  const lid = lessonId || getActiveTutorLessonId();
  if (!Array.isArray(aiTutorState.historiesByLesson[lid])) {
    aiTutorState.historiesByLesson[lid] = [];
  }
  return aiTutorState.historiesByLesson[lid];
}

function stripLeadingRomanHeading(titleStr) {
  return String(titleStr || "").trim().replace(/^[IVXLCDM]+\.\s+/i, "");
}

function formatLessonDisplayLabel(badge, title, options) {
  const opts = options || {};
  const sep = opts.separator || " – ";
  const cleanTitle = stripLeadingRomanHeading(title);
  const rawBadge = String(badge || "").trim();
  if (!rawBadge) return cleanTitle || String(title || "").trim();
  const displayBadge = opts.compact
    ? rawBadge.replace(/^Chương\s+(\d+)\s*•\s*Mục\s+/i, "Ch.$1 • Mục ")
    : rawBadge;
  return cleanTitle ? (displayBadge + sep + cleanTitle) : displayBadge;
}

function getActiveLessonContextForAI() {
  const lessonId = getActiveTutorLessonId();
  if (lessonId === FREE_CHAT_CONTEXT_ID) {
    return {
      lessonId: FREE_CHAT_CONTEXT_ID,
      isFreeChat: true,
      badge: "Bạn Đồng Hành",
      title: "Trò chuyện tự do & Cổ vũ tinh thần",
      activeTabLabel: "Chế độ Trò chuyện tự do & Cổ vũ tinh thần PHI1001"
    };
  }

  const lesson = LESSONS_DATA[lessonId] || {};
  let activeTabLabel = "Tóm tắt lý thuyết";
  if (lessonId === currentLessonId && currentActiveViewId === "view-materials") {
    if (activeMaterialTabMode === "slide") {
      activeTabLabel = "Slide bài giảng (Trang " + (pdfCache.slide.currentPage || 1) + " / " + pdfCache.slide.totalPages + ")";
    } else if (activeMaterialTabMode === "book") {
      activeTabLabel = "Giáo trình Bộ GD&ĐT (Trang PDF " + (pdfCache.book.currentPage || 1) + " / " + pdfCache.book.totalPages + ")";
    }
  } else if (lesson.slideStartPage) {
    activeTabLabel = "Slide tr. " + lesson.slideStartPage;
  }

  return {
    lessonId: lessonId,
    isFreeChat: false,
    badge: lesson.badge || "",
    title: lesson.title || "Triết học Mác - Lênin",
    activeTabLabel: activeTabLabel
  };
}

function syncCompanionLessonSelectorOptions() {
  const selectEl = document.getElementById("companion-lesson-select");
  if (!selectEl) return;

  const keys = getLessonKeys();
  const sig = keys.join(",");
  if (selectEl.getAttribute("data-populated-sig") !== sig) {
    const optionsHtml = keys.map(function (k, idx) {
      const item = LESSONS_DATA[k] || {};
      const prefix = item.badge ? item.badge : ("Chuyên đề " + (idx + 1));
      const label = formatLessonDisplayLabel(prefix, item.title || k, { compact: true, separator: " – " });
      return '<option value="' + escapeHtml(k) + '">' + escapeHtml(label) + '</option>';
    }).join("") + '<option value="' + FREE_CHAT_CONTEXT_ID + '">💬 Trò chuyện tự do &amp; Cổ vũ tinh thần</option>';
    selectEl.innerHTML = optionsHtml;
    selectEl.setAttribute("data-populated-sig", sig);
  }

  const activeId = getActiveTutorLessonId();
  if (Array.from(selectEl.options).some(function (o) { return o.value === activeId; })) {
    selectEl.value = activeId;
  }
}

function syncCompanionWorkspaceUI() {
  syncCompanionLessonSelectorOptions();
  updateAiTutorContextBadge();
  syncMajorSelectorsUI(activeStudentMajor);

  const mistakeCountEl = document.getElementById("companion-mistakes-count");
  if (mistakeCountEl) {
    mistakeCountEl.textContent = String(getValidMistakeQuestionIdsList().length);
  }

  const openLessonBtn = document.getElementById("companion-open-lesson-btn");
  if (openLessonBtn) {
    const activeCtxId = getActiveTutorLessonId();
    openLessonBtn.textContent = activeCtxId === FREE_CHAT_CONTEXT_ID
      ? "📖 Mở Không gian học liệu"
      : "📖 Mở tài liệu bài này";
  }

  if (currentActiveViewId === "view-companion" && getLessonKeys().length > 0) {
    loadAiChatForLesson(getActiveTutorLessonId());
  }
}

function updateAiTutorContextBadge() {
  const ctx = getActiveLessonContextForAI();
  const badgeEl = document.getElementById("ai-tutor-context-badge");
  const titleEl = document.getElementById("ai-tutor-header-title");
  const clearBtnEl = document.getElementById("ai-tutor-clear-btn");
  const isCommunityMode = communityChatState.activeTab === "community";

  if (titleEl) {
    titleEl.textContent = isCommunityMode
      ? "Cộng đồng • Sinh viên PHI1001"
      : "Cú Phi • Trợ giảng Triết học";
  }
  if (clearBtnEl) {
    clearBtnEl.hidden = isCommunityMode;
  }

  if (badgeEl) {
    if (isCommunityMode) {
      badgeEl.textContent = "Thảo luận học tập realtime • 40 tin gần nhất";
    } else if (ctx.isFreeChat) {
      badgeEl.textContent = "Chế độ: Trò chuyện tự do & Cổ vũ tinh thần";
    } else {
      const shortBadge = ctx.badge || "PHI1001";
      if (currentActiveViewId === "view-materials" && activeMaterialTabMode !== "summary") {
        const pg = activeMaterialTabMode === "book" ? pdfCache.book.currentPage : pdfCache.slide.currentPage;
        const srcName = activeMaterialTabMode === "book" ? "Sách PDF tr." : "Slide tr.";
        badgeEl.textContent = "Đang bám sát: " + shortBadge + " • " + srcName + " " + pg;
      } else {
        badgeEl.textContent = "Đang bám sát: " + formatLessonDisplayLabel(shortBadge, ctx.title, { separator: " – " });
      }
    }
  }

  const compTitleEl = document.getElementById("companion-context-title");
  const compSubEl = document.getElementById("companion-context-sub");
  const compSelectEl = document.getElementById("companion-lesson-select");
  if (compSelectEl && Array.from(compSelectEl.options).some(function (o) { return o.value === ctx.lessonId; })) {
    compSelectEl.value = ctx.lessonId;
  }
  if (compTitleEl) {
    compTitleEl.textContent = ctx.isFreeChat
      ? "Bạn Đồng Hành Cú Phi: 💬 Trò chuyện tự do & Cổ vũ tinh thần"
      : ("Đang học cùng Cú Phi: " + formatLessonDisplayLabel(ctx.badge, ctx.title, { separator: " – " }));
  }
  if (compSubEl) {
    if (ctx.isFreeChat) {
      compSubEl.textContent =
        "Tâm sự áp lực ôn thi, hỏi kinh nghiệm học hoặc tổng hợp liên chương PHI1001";
    } else {
      const lesson = LESSONS_DATA[ctx.lessonId] || {};
      const subParts = [];
      if (lesson.bookPrintPages) {
        subParts.push("Giáo trình Bộ GD&ĐT tr. " + lesson.bookPrintPages);
      }
      if (lesson.slideStartPage) {
        subParts.push("Slide tr. " + lesson.slideStartPage);
      }
      compSubEl.textContent = subParts.length > 0
        ? subParts.join(" • ")
        : "Giáo trình Bộ GD&ĐT (2021)";
    }
  }
}

function getAiChatMessageContainers() {
  const list = [];
  const popupMsgs = document.getElementById("ai-tutor-messages");
  const compMsgs = document.getElementById("companion-messages");
  if (popupMsgs) list.push(popupMsgs);
  if (compMsgs) list.push(compMsgs);
  return list;
}

function renderAiTutorWelcomeMessage() {
  const containers = getAiChatMessageContainers();
  if (containers.length === 0) return;
  aiPinPayloads = [];
  const ctx = getActiveLessonContextForAI();
  const introSubHtml = ctx.isFreeChat
    ? "<p>Mình đang ở chế độ <strong>Trò chuyện tự do &amp; Cổ vũ tinh thần</strong>. Bạn muốn chia sẻ cảm xúc ôn thi hay hỏi tổng hợp kiến thức Triết học Mác – Lênin thì cứ nhắn mình nhé!</p>"
    : ('<p>Mình đã ghi nhớ ngữ cảnh chuyên đề bạn đang chọn (<strong>' + escapeHtml(formatLessonDisplayLabel(ctx.badge, ctx.title, { separator: " – " })) + '</strong>). Bấm gợi ý nhanh hoặc nhắn câu hỏi bất kỳ cho Cú Phi nhé!</p>');

  const welcomeHtml =
    '<div class="ai-chat-row is-bot">' +
      '<div class="ai-chat-bot-avatar" aria-hidden="true">' + getCuPhiMascotSvg(26, false) + '</div>' +
      '<div class="ai-chat-bubble is-bot">' +
        '<p>Chào bạn! Mình là <strong>Cú Phi 🦉</strong> — bạn đồng hành học Triết học Mác - Lênin (chuẩn Giáo trình Bộ GD&amp;ĐT).</p>' +
        introSubHtml +
      '</div>' +
    '</div>';

  containers.forEach(function (el) {
    el.innerHTML = welcomeHtml;
  });
}

function renderAiTutorConversationForLesson(lessonId) {
  const lid = lessonId || getActiveTutorLessonId();
  const containers = getAiChatMessageContainers();
  if (containers.length === 0) return;

  const historyList = getTutorHistoryForLesson(lid);
  if (historyList.length === 0) {
    renderAiTutorWelcomeMessage();
    return;
  }

  containers.forEach(function (el) { el.innerHTML = ""; });
  aiPinPayloads = [];
  historyList.forEach(function (turn) {
    if (turn.role === "model") {
      appendAiTutorBubble("bot", formatAiSafeRichHtml(turn.text), true, {
        pinnable: true,
        rawText: turn.text,
        lessonId: lid
      });
    } else {
      appendAiTutorBubble("user", turn.text, false);
    }
  });
}

async function loadAiChatForLesson(lessonId) {
  const lid = lessonId || getActiveTutorLessonId();
  if (!lid) return;

  const uid = activeStudentUser ? activeStudentUser.uid : "";
  if (!Object.prototype.hasOwnProperty.call(aiTutorState.historiesByLesson, lid)) {
    aiTutorState.historiesByLesson[lid] = readLocalAiChatHistory(uid, lid);
  }

  if (lid === getActiveTutorLessonId()) {
    renderAiTutorConversationForLesson(lid);
  }

  if (!uid || aiTutorState.loadedRemoteLessons[lid]) {
    return;
  }
  aiTutorState.loadedRemoteLessons[lid] = true;

  try {
    const remote = await loadAiChatHistoryFromFirestore(uid, lid);
    if (remote && Array.isArray(remote.messages) && remote.messages.length > 0) {
      const localList = aiTutorState.historiesByLesson[lid] || [];
      if (localList.length === 0 || remote.messages.length >= localList.length) {
        aiTutorState.historiesByLesson[lid] = remote.messages.slice(-30);
        writeLocalAiChatHistory(uid, lid, aiTutorState.historiesByLesson[lid]);
        if (lid === getActiveTutorLessonId()) {
          renderAiTutorConversationForLesson(lid);
        }
      }
    }
  } catch (err) {
    console.warn("[AI Chat History] Không thể tải lịch sử chat từ Firestore:", err);
  }
}

async function persistAiChatForLesson(lessonId) {
  const lid = lessonId || getActiveTutorLessonId();
  const list = getTutorHistoryForLesson(lid).slice(-30);
  aiTutorState.historiesByLesson[lid] = list;

  if (!activeStudentUser || !activeStudentUser.uid) return;
  const uid = activeStudentUser.uid;
  writeLocalAiChatHistory(uid, lid, list);
  await saveAiChatHistoryToFirestore(uid, lid, list);
}

function setAiTutorFullscreen(isFullscreen) {
  const nextFs = Boolean(isFullscreen);
  aiTutorState.isFullscreen = nextFs;
  const panelEl = document.getElementById("ai-tutor-panel");
  const fsBtn = document.getElementById("ai-tutor-fullscreen-btn");
  if (panelEl) {
    panelEl.classList.toggle("is-fullscreen", nextFs);
  }
  if (fsBtn) {
    fsBtn.textContent = nextFs ? "⤡" : "⤢";
    fsBtn.setAttribute("aria-pressed", nextFs ? "true" : "false");
    fsBtn.setAttribute("title", nextFs ? "Thu nhỏ về khung popup (Esc)" : "Phóng to toàn màn hình");
    fsBtn.setAttribute("aria-label", nextFs ? "Thu nhỏ về khung popup" : "Phóng to toàn màn hình");
  }
}

function setAiTutorPanelOpen(isOpen) {
  aiTutorState.isOpen = Boolean(isOpen);
  const panelEl = document.getElementById("ai-tutor-panel");
  const fabEl = document.getElementById("ai-tutor-fab-btn");
  const aiInputEl = document.getElementById("ai-tutor-input");
  const communityInputEl = document.getElementById("popup-community-input");

  if (panelEl) {
    panelEl.classList.toggle("is-open", aiTutorState.isOpen);
    panelEl.setAttribute("aria-hidden", aiTutorState.isOpen ? "false" : "true");
  }
  if (fabEl) {
    fabEl.setAttribute("aria-expanded", aiTutorState.isOpen ? "true" : "false");
  }
  syncCuPhiSpeechBubbleVisibility();
  syncCommunitySubscriptionLifecycle();

  if (aiTutorState.isOpen) {
    updateAiTutorContextBadge();
    if (communityChatState.activeTab === "community") {
      scrollVisibleCommunityListsToBottom();
      if (communityInputEl) {
        setTimeout(function () { communityInputEl.focus(); }, 60);
      }
    } else {
      loadAiChatForLesson(getActiveTutorLessonId());
      if (aiInputEl) {
        setTimeout(function () { aiInputEl.focus(); }, 60);
      }
    }
  } else {
    setAiTutorFullscreen(false);
  }
}

function appendAiTutorBubble(role, contentStr, isRichHtml, bubbleOptions) {
  const containers = getAiChatMessageContainers();
  if (containers.length === 0) return;

  const opts = bubbleOptions || {};
  let pinIdx = -1;
  if (role === "bot" && opts.pinnable && opts.rawText) {
    const rawCtxId = opts.lessonId || getActiveTutorLessonId();
    const fallbackNoteLessonId = (currentLessonId && LESSONS_DATA[currentLessonId])
      ? currentLessonId
      : (getLessonKeys()[0] || "ch1-bai1");
    pinIdx = aiPinPayloads.length;
    aiPinPayloads.push({
      rawText: String(opts.rawText),
      lessonId: rawCtxId === FREE_CHAT_CONTEXT_ID ? fallbackNoteLessonId : rawCtxId
    });
  }

  containers.forEach(function (messagesEl) {
    const bubble = document.createElement("div");
    bubble.className = "ai-chat-bubble " + (role === "user" ? "is-user" : "is-bot");
    bubble.innerHTML = isRichHtml ? contentStr : ("<p>" + escapeHtml(contentStr) + "</p>");

    if (pinIdx >= 0) {
      const actionsRow = document.createElement("div");
      actionsRow.className = "ai-bubble-actions";
      actionsRow.innerHTML =
        '<button type="button" class="ai-pin-note-btn" data-ai-pin-idx="' + pinIdx + '">' +
          '📌 Ghim vào Ghi chú' +
        '</button>';
      bubble.appendChild(actionsRow);
    }

    if (role === "bot") {
      const row = document.createElement("div");
      row.className = "ai-chat-row is-bot";
      const avatar = document.createElement("div");
      avatar.className = "ai-chat-bot-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.innerHTML = getCuPhiMascotSvg(26, false);
      row.appendChild(avatar);
      row.appendChild(bubble);
      messagesEl.appendChild(row);
    } else {
      messagesEl.appendChild(bubble);
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

function cleanAiMarkdownForNote(rawText) {
  return String(rawText || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^([-*_])\1{2,}$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function pinAiResponseToLessonNote(pinIdx, triggerBtn) {
  const payload = aiPinPayloads[pinIdx];
  if (!payload || !payload.rawText) return;

  const fallbackLessonId = (currentLessonId && LESSONS_DATA[currentLessonId])
    ? currentLessonId
    : (getLessonKeys()[0] || "ch1-bai1");
  const targetLessonId = (payload.lessonId && payload.lessonId !== FREE_CHAT_CONTEXT_ID && LESSONS_DATA[payload.lessonId])
    ? payload.lessonId
    : fallbackLessonId;
  const cleanText = cleanAiMarkdownForNote(payload.rawText);
  if (!cleanText) return;

  const now = new Date();
  const timeStamp =
    String(now.getDate()).padStart(2, "0") + "/" +
    String(now.getMonth() + 1).padStart(2, "0") + " " +
    String(now.getHours()).padStart(2, "0") + ":" +
    String(now.getMinutes()).padStart(2, "0");

  const stampedBlock = "[📌 Trợ giảng AI • " + timeStamp + "]\n" + cleanText;
  const uid = activeStudentUser ? activeStudentUser.uid : "";
  const textareaEl = document.getElementById("lesson-personal-note-input");

  let existingNote = "";
  if (targetLessonId === currentLessonId && textareaEl) {
    existingNote = String(textareaEl.value || "");
  } else if (Object.prototype.hasOwnProperty.call(notesCacheByLesson, targetLessonId)) {
    existingNote = String(notesCacheByLesson[targetLessonId] || "");
  } else if (uid) {
    try {
      existingNote = localStorage.getItem(getNoteStorageKey(uid, targetLessonId)) || "";
    } catch (e) {}
  }

  const combinedNote = (existingNote.trim()
    ? (existingNote.trimEnd() + "\n\n" + stampedBlock)
    : stampedBlock
  ).slice(0, 20000);

  notesCacheByLesson[targetLessonId] = combinedNote;
  if (uid) {
    try {
      localStorage.setItem(getNoteStorageKey(uid, targetLessonId), combinedNote);
    } catch (e) {}
  }

  if (targetLessonId === currentLessonId && textareaEl) {
    textareaEl.value = combinedNote;
    noteInputDirtyByLesson[targetLessonId] = true;
    await savePersonalNoteForCurrentLesson(false);
  } else if (uid && db) {
    try {
      const lesson = LESSONS_DATA[targetLessonId] || {};
      const ref = doc(db, "users", uid, "notes", targetLessonId);
      await setDoc(
        ref,
        {
          uid: uid,
          lessonId: targetLessonId,
          lessonTitle: lesson.title || targetLessonId,
          content: combinedNote,
          updatedAt: serverTimestamp(),
          updatedAtClientISO: new Date().toISOString()
        },
        { merge: true }
      );
      lastSavedNotesByLesson[targetLessonId] = combinedNote;
      noteInputDirtyByLesson[targetLessonId] = false;
    } catch (err) {
      console.error("[Pin AI Note Error]", err);
    }
  }

  document.querySelectorAll('[data-ai-pin-idx="' + pinIdx + '"]').forEach(function (btnEl) {
    btnEl.classList.add("is-pinned");
    btnEl.textContent = "✓ Đã ghim vào Ghi chú";
  });

  const targetLessonObj = LESSONS_DATA[targetLessonId] || {};
  showFriendlyBanner(
    "📌 Đã ghim nội dung Trợ giảng AI vào Ghi chú (" + (targetLessonObj.badge || targetLessonId) + ")!",
    "success",
    3500
  );
}

function showAiTutorTypingIndicator() {
  const containers = getAiChatMessageContainers();
  if (containers.length === 0) return;
  removeAiTutorTypingIndicator();

  containers.forEach(function (messagesEl) {
    const row = document.createElement("div");
    row.className = "ai-chat-row is-bot ai-typing-row";
    row.setAttribute("data-ai-typing-row", "true");
    row.setAttribute("aria-label", "Cú Phi đang soạn câu trả lời");

    const avatar = document.createElement("div");
    avatar.className = "ai-chat-bot-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.innerHTML = getCuPhiMascotSvg(26, false);

    const typingEl = document.createElement("div");
    typingEl.className = "ai-chat-bubble is-bot ai-typing-indicator";
    typingEl.innerHTML =
      '<span class="ai-typing-dot"></span>' +
      '<span class="ai-typing-dot"></span>' +
      '<span class="ai-typing-dot"></span>';

    row.appendChild(avatar);
    row.appendChild(typingEl);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

function removeAiTutorTypingIndicator() {
  document.querySelectorAll("[data-ai-typing-row]").forEach(function (el) {
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  });
}

async function sendAiTutorMessage(rawMessage, options) {
  const opts = options || {};
  const trimmed = String(rawMessage || "").trim();
  if (!trimmed || aiTutorState.isSending) return;

  if (communityChatState.activeTab !== "cuphi") {
    setChatWindowTab("cuphi", { skipFocus: true });
  }

  if (!opts.fromCompanion && currentActiveViewId !== "view-companion" && !aiTutorState.isOpen) {
    setAiTutorPanelOpen(true);
  }

  const popupInputEl = document.getElementById("ai-tutor-input");
  const compInputEl = document.getElementById("companion-input");
  const popupSendBtn = document.getElementById("ai-tutor-send-btn");
  const compSendBtn = document.getElementById("companion-send-btn");
  const quickActionBtns = document.querySelectorAll(".ai-tutor-chip-btn, .companion-mode-btn");
  const targetLessonId = getActiveTutorLessonId();
  const lessonHistory = getTutorHistoryForLesson(targetLessonId);

  const activeInputEl = opts.fromCompanion ? compInputEl : popupInputEl;
  if (activeInputEl) {
    activeInputEl.value = "";
    activeInputEl.style.height = "";
    activeInputEl.style.overflowY = "hidden";
  }

  appendAiTutorBubble("user", trimmed, false);
  showAiTutorTypingIndicator();

  aiTutorState.isSending = true;
  if (popupSendBtn) popupSendBtn.disabled = true;
  if (compSendBtn) compSendBtn.disabled = true;
  quickActionBtns.forEach(function (b) { b.disabled = true; });

  try {
    const lessonContext = getActiveLessonContextForAI();
    const res = await callServerlessAiEndpoint({
      mode: "chat",
      lessonId: targetLessonId,
      activeTabLabel: lessonContext.activeTabLabel,
      studentMajor: activeStudentMajor,
      message: trimmed,
      history: lessonHistory.slice(-6)
    });

    removeAiTutorTypingIndicator();
    const replyText = String(res.reply || "").trim();
    appendAiTutorBubble("bot", formatAiSafeRichHtml(replyText), true, {
      pinnable: true,
      rawText: replyText,
      lessonId: targetLessonId
    });

    lessonHistory.push({ role: "user", text: trimmed });
    lessonHistory.push({ role: "model", text: replyText });
    if (lessonHistory.length > 30) {
      aiTutorState.historiesByLesson[targetLessonId] = lessonHistory.slice(-30);
    }
    await persistAiChatForLesson(targetLessonId);
  } catch (err) {
    removeAiTutorTypingIndicator();
    console.error("[AI Tutor Error]", err);
    const errMsg = err && err.message
      ? err.message
      : FRIENDLY_AI_CLIENT_ERROR_MSG;
    appendAiTutorBubble(
      "bot",
      '<p style="color:var(--color-danger);font-weight:600;">⚠ ' + escapeHtml(errMsg) + '</p>',
      true
    );
  } finally {
    aiTutorState.isSending = false;
    if (popupSendBtn) popupSendBtn.disabled = false;
    if (compSendBtn) compSendBtn.disabled = false;
    quickActionBtns.forEach(function (b) { b.disabled = false; });
  }
}

/* ============================================================================
   TÍNH NĂNG 7B: TAB CỘNG ĐỒNG — CHAT HỌC TẬP REALTIME GIỮA SINH VIÊN
   - Gộp chung cửa sổ với Trợ giảng Cú Phi (Popup nổi & Mục 6. Bạn Đồng Hành).
   - Tối ưu quota Firebase Spark: chỉ mở tối đa 1 onSnapshot khi tab Cộng đồng
     đang hiển thị thực tế; tự động unsubscribe() khi chuyển về Cú Phi hoặc đóng.
   - Chống XSS tuyệt đối: mọi chuỗi do người dùng tạo đều đi qua escapeHtml().
   ============================================================================ */

function getCommunityAvatarColorByUid(uid) {
  const str = String(uid || "student");
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % COMMUNITY_AVATAR_PALETTE.length;
  return COMMUNITY_AVATAR_PALETTE[idx];
}

function getCommunityInitialLetter(authorName) {
  const clean = String(authorName || "").trim();
  if (!clean) return "S";
  const ch = Array.from(clean)[0] || "S";
  return ch.toLocaleUpperCase("vi-VN");
}

function formatCommunityClockHHMM(ms) {
  const d = ms ? new Date(ms) : new Date();
  if (Number.isNaN(d.getTime())) return "--:--";
  return (
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}

function formatCommunityFullTooltipTime(ms) {
  const d = ms ? new Date(ms) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return (
    String(d.getDate()).padStart(2, "0") + "/" +
    String(d.getMonth() + 1).padStart(2, "0") + "/" +
    d.getFullYear() + " " +
    String(d.getHours()).padStart(2, "0") + ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}

function getCommunityMessageListElements() {
  const list = [];
  const popupList = document.getElementById("popup-community-messages");
  const compList = document.getElementById("companion-community-messages");
  if (popupList) list.push(popupList);
  if (compList) list.push(compList);
  return list;
}

function isElementNearScrollBottom(el) {
  if (!el) return true;
  if (el.clientHeight <= 0 || el.scrollHeight <= 0) return true;
  return (el.scrollHeight - el.scrollTop - el.clientHeight) <= 72;
}

function scrollVisibleCommunityListsToBottom() {
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(function () {
      getCommunityMessageListElements().forEach(function (el) {
        if (el.clientHeight > 0) {
          el.scrollTop = el.scrollHeight;
        }
      });
    });
  } else {
    getCommunityMessageListElements().forEach(function (el) {
      el.scrollTop = el.scrollHeight;
    });
  }
}

function isCommunityTabActivelyOpen() {
  if (communityChatState.activeTab !== "community") {
    return false;
  }
  return Boolean(aiTutorState.isOpen || currentActiveViewId === "view-companion");
}

function stopCommunityRealtimeSubscription() {
  if (typeof communityChatState.unsubscribe === "function") {
    const unsub = communityChatState.unsubscribe;
    communityChatState.unsubscribe = null;
    try {
      unsub();
    } catch (err) {
      console.warn("[Community Chat] Lỗi khi ngắt onSnapshot:", err);
    }
  }
  communityChatState.isListening = false;
  communityChatState.hasInitialSnapshot = false;
}

function syncCommunitySubscriptionLifecycle() {
  const shouldListen = Boolean(
    activeStudentUser &&
    activeStudentUser.uid &&
    isCommunityTabActivelyOpen()
  );

  if (!shouldListen) {
    stopCommunityRealtimeSubscription();
    if (isCommunityTabActivelyOpen() && (!activeStudentUser || !activeStudentUser.uid)) {
      renderCommunityMessagesUI({ forceScrollBottom: false });
    }
    return;
  }

  // Đã có 1 onSnapshot đang mở -> giữ nguyên, không tạo listener thứ 2
  if (communityChatState.isListening && typeof communityChatState.unsubscribe === "function") {
    renderCommunityMessagesUI({ forceScrollBottom: false });
    return;
  }

  communityChatState.isListening = true;
  communityChatState.hasInitialSnapshot = false;
  communityChatState.errorText = "";
  renderCommunityMessagesUI({ forceScrollBottom: false });

  communityChatState.unsubscribe = subscribeCommunityMessages(
    function (messages) {
      const isInitialLoad = !communityChatState.hasInitialSnapshot;
      const shouldForceScroll = Boolean(isInitialLoad || communityChatState.forceScrollOnNextSnapshot);
      communityChatState.hasInitialSnapshot = true;
      communityChatState.forceScrollOnNextSnapshot = false;
      communityChatState.errorText = "";
      communityChatState.messages = Array.isArray(messages) ? messages : [];

      if (communityChatState.replyTo) {
        const stillExists = communityChatState.messages.some(function (m) {
          return m && m.id === communityChatState.replyTo.id;
        });
        if (!stillExists && communityChatState.messages.length > 0 && !isInitialLoad) {
          // Giữ nguyên preview nếu tin cũ trôi qua 40 tin, chỉ xóa khi chính user vừa xóa tin đó
        }
      }

      renderCommunityMessagesUI({ forceScrollBottom: shouldForceScroll });
    },
    function (err) {
      communityChatState.hasInitialSnapshot = true;
      const code = err && err.code ? String(err.code) : "";
      communityChatState.errorText = (code === "permission-denied" || code === "firestore/permission-denied")
        ? "Chưa thể tải tin nhắn Cộng đồng (kiểm tra quyền truy cập Firestore)."
        : "Không thể kết nối phòng Cộng đồng lúc này. Vui lòng thử lại sau.";
      renderCommunityMessagesUI({ forceScrollBottom: false });
    }
  );
}

function setChatWindowTab(nextTab, options) {
  const opts = options || {};
  const normalizedTab = nextTab === "community" ? "community" : "cuphi";
  const isCommunity = normalizedTab === "community";
  communityChatState.activeTab = normalizedTab;

  const tabConfigs = [
    {
      cuphiBtn: document.getElementById("popup-tab-btn-cuphi"),
      commBtn: document.getElementById("popup-tab-btn-community"),
      cuphiPane: document.getElementById("popup-pane-cuphi"),
      commPane: document.getElementById("popup-pane-community")
    },
    {
      cuphiBtn: document.getElementById("companion-tab-btn-cuphi"),
      commBtn: document.getElementById("companion-tab-btn-community"),
      cuphiPane: document.getElementById("companion-pane-cuphi"),
      commPane: document.getElementById("companion-pane-community")
    }
  ];

  tabConfigs.forEach(function (cfg) {
    if (cfg.cuphiBtn) {
      cfg.cuphiBtn.classList.toggle("is-active", !isCommunity);
      cfg.cuphiBtn.setAttribute("aria-selected", !isCommunity ? "true" : "false");
    }
    if (cfg.commBtn) {
      cfg.commBtn.classList.toggle("is-active", isCommunity);
      cfg.commBtn.setAttribute("aria-selected", isCommunity ? "true" : "false");
    }
    if (cfg.cuphiPane) {
      cfg.cuphiPane.classList.toggle("is-active", !isCommunity);
      cfg.cuphiPane.hidden = isCommunity;
    }
    if (cfg.commPane) {
      cfg.commPane.classList.toggle("is-active", isCommunity);
      cfg.commPane.hidden = !isCommunity;
    }
  });

  updateAiTutorContextBadge();
  syncCommunityReplyPreviewUI();
  syncCommunityDraftAndControlsUI();
  syncCommunitySubscriptionLifecycle();

  if (isCommunity) {
    scrollVisibleCommunityListsToBottom();
    if (!opts.skipFocus) {
      const targetInput = currentActiveViewId === "view-companion"
        ? document.getElementById("companion-community-input")
        : document.getElementById("popup-community-input");
      if (targetInput) {
        setTimeout(function () { targetInput.focus(); }, 40);
      }
    }
  } else {
    getAiChatMessageContainers().forEach(function (el) {
      if (el.clientHeight > 0) {
        el.scrollTop = el.scrollHeight;
      }
    });
    if (!opts.skipFocus) {
      const targetAiInput = currentActiveViewId === "view-companion"
        ? document.getElementById("companion-input")
        : document.getElementById("ai-tutor-input");
      if (targetAiInput && (currentActiveViewId === "view-companion" || aiTutorState.isOpen)) {
        setTimeout(function () { targetAiInput.focus(); }, 40);
      }
    }
  }
}

function buildSingleCommunityMessageHtml(msg, currentUid) {
  const safeId = escapeHtml(msg.id);
  const safeAuthor = escapeHtml(msg.authorName || "Sinh viên");
  const safeInitial = escapeHtml(getCommunityInitialLetter(msg.authorName));
  const avatarBg = getCommunityAvatarColorByUid(msg.uid);
  const isOwn = Boolean(currentUid && msg.uid && msg.uid === currentUid);
  const hasMajor = Boolean(msg.major && msg.major !== "Chung (Tất cả ngành)");
  const safeMajorHtml = hasMajor
    ? ('<span class="community-major-badge" title="Chuyên ngành: ' + escapeHtml(msg.major) + '">🎓 ' + escapeHtml(msg.major) + '</span>')
    : "";
  const selfTagHtml = isOwn
    ? '<span class="community-self-tag">Bạn</span>'
    : "";
  const safeClock = escapeHtml(formatCommunityClockHHMM(msg.createdAtMs));
  const safeFullTime = escapeHtml(formatCommunityFullTooltipTime(msg.createdAtMs));

  let quoteHtml = "";
  if (msg.replyTo && msg.replyTo.authorName) {
    const qTargetId = escapeHtml(msg.replyTo.id || "");
    const qAuthor = escapeHtml(msg.replyTo.authorName);
    const qSnippet = escapeHtml(msg.replyTo.text || "");
    quoteHtml =
      '<div class="community-quote-box" data-community-quote-jump="' + qTargetId + '" title="Bấm để xem tin nhắn gốc">' +
        '<span class="community-quote-author">↩ ' + qAuthor + '</span>' +
        '<span class="community-quote-text">' + qSnippet + '</span>' +
      '</div>';
  }

  const isDeleting = Boolean(communityChatState.deletingMessageIds[msg.id]);
  const deleteBtnHtml = isOwn
    ? (
      '<button type="button" class="community-action-btn is-delete" data-community-action="delete" data-msg-id="' + safeId + '"' + (isDeleting ? " disabled" : "") + '>' +
        (isDeleting ? "Đang xóa..." : "Xóa") +
      '</button>'
    )
    : "";

  return (
    '<article class="community-msg-item' + (isOwn ? " is-own" : "") + '" data-community-msg-id="' + safeId + '">' +
      '<div class="community-avatar" style="background-color:' + avatarBg + ';" aria-hidden="true">' + safeInitial + '</div>' +
      '<div class="community-msg-body">' +
        '<div class="community-msg-meta">' +
          '<span class="community-author-name">' + safeAuthor + '</span>' +
          selfTagHtml +
          safeMajorHtml +
          '<time class="community-msg-time" title="' + safeFullTime + '">' + safeClock + '</time>' +
        '</div>' +
        quoteHtml +
        '<div class="community-msg-text">' + escapeHtml(msg.text) + '</div>' +
        '<div class="community-msg-actions">' +
          '<button type="button" class="community-action-btn" data-community-action="reply" data-msg-id="' + safeId + '">Trả lời</button>' +
          deleteBtnHtml +
        '</div>' +
      '</div>' +
    '</article>'
  );
}

function renderCommunityMessagesUI(options) {
  const opts = options || {};
  const containers = getCommunityMessageListElements();
  if (containers.length === 0) return;

  const currentUid = activeStudentUser && activeStudentUser.uid ? activeStudentUser.uid : "";
  let innerHtml = "";

  if (!currentUid) {
    innerHtml =
      '<div class="community-state-box">' +
        '<span class="community-state-icon" aria-hidden="true">🔐</span>' +
        '<span class="community-state-title">Đang đồng bộ tài khoản...</span>' +
        '<span>Phòng thảo luận sẽ tự động kết nối ngay khi xác thực xong.</span>' +
      '</div>';
  } else if (communityChatState.errorText) {
    innerHtml =
      '<div class="community-state-box">' +
        '<span class="community-state-icon" aria-hidden="true">⚠️</span>' +
        '<span class="community-state-title">Tạm gián đoạn kết nối</span>' +
        '<span>' + escapeHtml(communityChatState.errorText) + '</span>' +
      '</div>';
  } else if (!communityChatState.hasInitialSnapshot) {
    innerHtml =
      '<div class="community-state-box">' +
        '<span class="community-state-icon" aria-hidden="true">⏳</span>' +
        '<span class="community-state-title">Đang tải phòng Cộng đồng...</span>' +
        '<span>Đang đồng bộ 40 tin nhắn học tập mới nhất.</span>' +
      '</div>';
  } else if (communityChatState.messages.length === 0) {
    innerHtml =
      '<div class="community-state-box">' +
        '<span class="community-state-icon" aria-hidden="true">👥</span>' +
        '<span class="community-state-title">Chưa có tin nhắn nào</span>' +
        '<span>Hãy là người đầu tiên mở đầu câu hỏi hoặc chia sẻ mẹo ôn thi PHI1001 nhé!</span>' +
      '</div>';
  } else {
    innerHtml = communityChatState.messages
      .map(function (msg) {
        return buildSingleCommunityMessageHtml(msg, currentUid);
      })
      .join("");
  }

  containers.forEach(function (el) {
    const wasNearBottom = isElementNearScrollBottom(el);
    const previousScrollTop = el.scrollTop;
    el.innerHTML = innerHtml;
    if (opts.forceScrollBottom || wasNearBottom) {
      el.scrollTop = el.scrollHeight;
    } else {
      el.scrollTop = previousScrollTop;
    }
  });
}

function setCommunityReplyTarget(msgObj) {
  if (!msgObj || !msgObj.id) {
    communityChatState.replyTo = null;
  } else {
    const snippet = String(msgObj.text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    communityChatState.replyTo = {
      id: String(msgObj.id),
      authorName: String(msgObj.authorName || "Sinh viên"),
      text: snippet
    };
  }
  syncCommunityReplyPreviewUI();
}

function syncCommunityReplyPreviewUI() {
  const pairs = [
    {
      box: document.getElementById("popup-community-reply-preview"),
      author: document.getElementById("popup-community-reply-author"),
      text: document.getElementById("popup-community-reply-text")
    },
    {
      box: document.getElementById("companion-community-reply-preview"),
      author: document.getElementById("companion-community-reply-author"),
      text: document.getElementById("companion-community-reply-text")
    }
  ];

  const reply = communityChatState.replyTo;
  pairs.forEach(function (p) {
    if (!p.box) return;
    if (!reply) {
      p.box.hidden = true;
      if (p.author) p.author.textContent = "";
      if (p.text) p.text.textContent = "";
    } else {
      p.box.hidden = false;
      if (p.author) p.author.textContent = reply.authorName;
      if (p.text) p.text.textContent = reply.text;
    }
  });
}

function getRemainingCommunityCooldownSec() {
  const diff = communityChatState.cooldownUntilMs - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

function autoResizeCommunityTextarea(textareaEl, maxPx) {
  if (!textareaEl) return;
  textareaEl.style.height = "auto";
  const cap = maxPx || 112;
  const nextHeight = Math.min(textareaEl.scrollHeight, cap);
  textareaEl.style.height = nextHeight + "px";
  textareaEl.style.overflowY = textareaEl.scrollHeight > cap ? "auto" : "hidden";
}

function syncCommunityDraftAndControlsUI(sourceInputEl) {
  const popupInput = document.getElementById("popup-community-input");
  const compInput = document.getElementById("companion-community-input");
  const popupCounter = document.getElementById("popup-community-char-count");
  const compCounter = document.getElementById("companion-community-char-count");
  const popupSendBtn = document.getElementById("popup-community-send-btn");
  const compSendBtn = document.getElementById("companion-community-send-btn");

  const draft = String(communityChatState.draftText || "");
  if (popupInput && popupInput !== sourceInputEl && popupInput.value !== draft) {
    popupInput.value = draft;
    autoResizeCommunityTextarea(popupInput, 112);
  }
  if (compInput && compInput !== sourceInputEl && compInput.value !== draft) {
    compInput.value = draft;
    autoResizeCommunityTextarea(compInput, 132);
  }

  const charLen = draft.length;
  const trimmedLen = draft.trim().length;
  const counterLabel = charLen + "/" + COMMUNITY_MAX_CHARS;

  [popupCounter, compCounter].forEach(function (cntEl) {
    if (!cntEl) return;
    cntEl.textContent = counterLabel;
    cntEl.classList.toggle("is-near-limit", charLen >= 360 && charLen < COMMUNITY_MAX_CHARS);
    cntEl.classList.toggle("is-at-limit", charLen >= COMMUNITY_MAX_CHARS);
  });

  const cooldownSec = getRemainingCommunityCooldownSec();
  const isDisabled = Boolean(
    communityChatState.isSending ||
    cooldownSec > 0 ||
    trimmedLen === 0 ||
    charLen > COMMUNITY_MAX_CHARS
  );
  const btnText = communityChatState.isSending
    ? "Đang gửi"
    : (cooldownSec > 0 ? ("Chờ " + cooldownSec + "s") : "Gửi ↑");

  [popupSendBtn, compSendBtn].forEach(function (btnEl) {
    if (!btnEl) return;
    btnEl.disabled = isDisabled;
    btnEl.textContent = btnText;
  });
}

function startCommunitySendCooldown() {
  communityChatState.cooldownUntilMs = Date.now() + COMMUNITY_SEND_COOLDOWN_MS;
  if (communityChatState.cooldownIntervalId !== null) {
    clearInterval(communityChatState.cooldownIntervalId);
  }
  syncCommunityDraftAndControlsUI();
  communityChatState.cooldownIntervalId = setInterval(function () {
    const rem = getRemainingCommunityCooldownSec();
    syncCommunityDraftAndControlsUI();
    if (rem <= 0 && communityChatState.cooldownIntervalId !== null) {
      clearInterval(communityChatState.cooldownIntervalId);
      communityChatState.cooldownIntervalId = null;
    }
  }, 250);
}

async function handleCommunityMessageSubmit() {
  if (communityChatState.isSending || getRemainingCommunityCooldownSec() > 0) {
    return;
  }

  const rawDraft = String(communityChatState.draftText || "");
  const trimmed = rawDraft.replace(/\r\n/g, "\n").trim();
  if (!trimmed) {
    return;
  }
  if (rawDraft.length > COMMUNITY_MAX_CHARS || trimmed.length > COMMUNITY_MAX_CHARS) {
    showFriendlyBanner("Tin nhắn không được vượt quá 400 ký tự.", "warning", 3200);
    return;
  }

  const replySnapshot = communityChatState.replyTo
    ? {
        id: communityChatState.replyTo.id,
        authorName: communityChatState.replyTo.authorName,
        text: communityChatState.replyTo.text
      }
    : null;

  communityChatState.isSending = true;
  syncCommunityDraftAndControlsUI();

  try {
    communityChatState.forceScrollOnNextSnapshot = true;
    await sendCommunityMessage({
      text: trimmed,
      major: activeStudentMajor,
      replyTo: replySnapshot
    });

    communityChatState.draftText = "";
    communityChatState.replyTo = null;
    const popupInput = document.getElementById("popup-community-input");
    const compInput = document.getElementById("companion-community-input");
    if (popupInput) {
      popupInput.value = "";
      popupInput.style.height = "";
      popupInput.style.overflowY = "hidden";
    }
    if (compInput) {
      compInput.value = "";
      compInput.style.height = "";
      compInput.style.overflowY = "hidden";
    }
    syncCommunityReplyPreviewUI();
    startCommunitySendCooldown();
    scrollVisibleCommunityListsToBottom();
  } catch (err) {
    communityChatState.forceScrollOnNextSnapshot = false;
    console.error("[Community Send Error]", err);
    showFriendlyBanner(
      "Không gửi được tin nhắn: " + (err && err.message ? err.message : "Lỗi kết nối mạng."),
      "warning",
      4000
    );
  } finally {
    communityChatState.isSending = false;
    syncCommunityDraftAndControlsUI();
  }
}

async function handleCommunityListClick(e, containerEl, correspondingInputEl) {
  const quoteBox = e.target.closest("[data-community-quote-jump]");
  if (quoteBox && containerEl) {
    const targetId = quoteBox.getAttribute("data-community-quote-jump") || "";
    if (targetId) {
      const targetRow = Array.from(containerEl.querySelectorAll("[data-community-msg-id]")).find(function (node) {
        return node.getAttribute("data-community-msg-id") === targetId;
      });
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
        targetRow.classList.add("is-flash-highlight");
        setTimeout(function () {
          targetRow.classList.remove("is-flash-highlight");
        }, 1400);
      }
    }
    return;
  }

  const actionBtn = e.target.closest("[data-community-action]");
  if (!actionBtn) return;

  const action = actionBtn.getAttribute("data-community-action");
  const msgId = actionBtn.getAttribute("data-msg-id") || "";
  if (!msgId) return;

  const msgObj = communityChatState.messages.find(function (m) {
    return m && m.id === msgId;
  });

  if (action === "reply") {
    if (!msgObj) return;
    setCommunityReplyTarget(msgObj);
    if (correspondingInputEl) {
      correspondingInputEl.focus();
    }
    return;
  }

  if (action === "delete") {
    const currentUid = activeStudentUser && activeStudentUser.uid ? activeStudentUser.uid : "";
    if (!msgObj || !currentUid || msgObj.uid !== currentUid) return;
    if (communityChatState.deletingMessageIds[msgId]) return;
    if (!window.confirm("Bạn muốn xóa tin nhắn này khỏi phòng Cộng đồng?")) {
      return;
    }

    communityChatState.deletingMessageIds[msgId] = true;
    renderCommunityMessagesUI({ forceScrollBottom: false });
    try {
      await deleteCommunityMessage(msgId);
      if (communityChatState.replyTo && communityChatState.replyTo.id === msgId) {
        setCommunityReplyTarget(null);
      }
    } catch (err) {
      console.error("[Community Delete Error]", err);
      showFriendlyBanner(
        "Không thể xóa tin nhắn: " + (err && err.message ? err.message : "Lỗi quyền truy cập."),
        "warning",
        3500
      );
    } finally {
      delete communityChatState.deletingMessageIds[msgId];
      renderCommunityMessagesUI({ forceScrollBottom: false });
    }
  }
}

/* ============================================================================
   TÍNH NĂNG 8: GIÁM KHẢO VẤN ĐÁP NGƯỢC SOCRATIC (mode: "socratic_viva")
   ============================================================================ */

function updateSocraticVivaMetaLabel() {
  const metaEl = document.getElementById("socratic-viva-lesson-meta");
  if (!metaEl) return;
  const lesson = LESSONS_DATA[socraticVivaState.lessonId] || {};
  const majorTag = activeStudentMajor !== "Chung (Tất cả ngành)" ? (" • Ngành: " + activeStudentMajor) : "";
  metaEl.textContent = (lesson.badge ? lesson.badge + " — " : "") + (lesson.title || "Chuyên đề") + majorTag;
}

function updateSocraticVivaStepper() {
  const stepper = document.getElementById("socratic-viva-progress-steps");
  if (!stepper) return;

  const activeStep = socraticVivaState.isFinished ? 4 : Math.min(3, Math.max(1, socraticVivaState.turnNumber));
  stepper.querySelectorAll("[data-viva-step]").forEach(function (pill) {
    const stepNum = parseInt(pill.getAttribute("data-viva-step"), 10) || 1;
    pill.classList.toggle("is-active", stepNum === activeStep);
    pill.classList.toggle("is-done", stepNum < activeStep || (socraticVivaState.isFinished && stepNum === 4));
  });
}

function renderSocraticVivaTranscript() {
  const msgEl = document.getElementById("socratic-viva-messages");
  const resultCardEl = document.getElementById("socratic-viva-result-card");
  const inputEl = document.getElementById("socratic-viva-input");
  const sendBtn = document.getElementById("socratic-viva-send-btn");

  updateSocraticVivaMetaLabel();
  updateSocraticVivaStepper();

  if (msgEl) {
    msgEl.innerHTML = socraticVivaState.transcript.map(function (entry) {
      if (entry.speaker === "student") {
        return '<div class="viva-bubble is-student"><p>' + escapeHtml(entry.text) + '</p></div>';
      }
      const turnTitle = entry.isFinished
        ? "🎓 Giám khảo AI • Kết luận phương pháp luận"
        : ("🎙️ Giám khảo AI • Vòng " + entry.turnNumber + "/3");
      const critiqueHtml = entry.hintOrCritique
        ? '<div class="viva-critique-box"><strong>💡 Gợi ý &amp; Nhận xét:</strong> ' + escapeHtml(entry.hintOrCritique) + '</div>'
        : "";
      return (
        '<div class="viva-bubble is-examiner">' +
          '<span class="viva-turn-badge">' + escapeHtml(turnTitle) + '</span>' +
          formatAiSafeRichHtml(entry.text) +
          critiqueHtml +
        '</div>'
      );
    }).join("");
    msgEl.scrollTop = msgEl.scrollHeight;
  }

  if (resultCardEl) {
    if (socraticVivaState.isFinished && socraticVivaState.finalResult) {
      const res = socraticVivaState.finalResult;
      const scoreText = typeof res.finalScore10 === "number" ? res.finalScore10.toFixed(1) : "0.0";
      const strengthsHtml = (res.strengths && res.strengths.length > 0)
        ? '<ul class="essay-grade-list">' + res.strengths.map(function (s) { return '<li>' + escapeHtml(s) + '</li>'; }).join("") + '</ul>'
        : '<p style="font-size:0.84rem;color:var(--text-muted);margin:0;">Cần rèn luyện thêm lập luận biện chứng.</p>';
      const weaknessesHtml = (res.weaknesses && res.weaknesses.length > 0)
        ? '<ul class="essay-grade-list">' + res.weaknesses.map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join("") + '</ul>'
        : '<p style="font-size:0.84rem;color:var(--color-success);margin:0;">Không phát hiện lỗ hổng khái niệm nghiêm trọng.</p>';

      resultCardEl.className = "socratic-viva-result-card is-visible";
      resultCardEl.innerHTML =
        '<div class="essay-grade-header" style="margin-bottom:0.65rem;padding-bottom:0.5rem;">' +
          '<div class="essay-grade-score-main">Kết quả Bảo vệ Vấn đáp: <strong>' + scoreText + ' / 10</strong></div>' +
          '<button type="button" class="btn btn-primary btn-sm" data-viva-action="restart">🔄 Vấn đáp tình huống mới</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.65rem;">' +
          '<div class="essay-grade-section is-strengths"><div class="essay-grade-sec-title">✅ Điểm mạnh lập luận</div>' + strengthsHtml + '</div>' +
          '<div class="essay-grade-section is-improvements"><div class="essay-grade-sec-title">🔧 Điểm cần củng cố</div>' + weaknessesHtml + '</div>' +
        '</div>';
    } else {
      resultCardEl.className = "socratic-viva-result-card";
      resultCardEl.innerHTML = "";
    }
  }

  if (inputEl && sendBtn) {
    const disabled = socraticVivaState.isSending || socraticVivaState.isFinished;
    inputEl.disabled = socraticVivaState.isFinished;
    sendBtn.disabled = disabled;
    inputEl.placeholder = socraticVivaState.isFinished
      ? "Đã hoàn thành buổi vấn đáp! Bấm '🔄 Vấn đáp tình huống mới' để thử tình huống khác."
      : "Trình bày lập luận phản biện của bạn (nêu bản chất khái niệm, phân tích biện chứng và ý nghĩa thực tiễn)...";
  }
}

function showSocraticVivaTyping() {
  const msgEl = document.getElementById("socratic-viva-messages");
  if (!msgEl) return;
  const existing = document.getElementById("viva-typing-bubble");
  if (existing) existing.remove();

  const el = document.createElement("div");
  el.id = "viva-typing-bubble";
  el.className = "viva-bubble is-examiner ai-typing-indicator";
  el.innerHTML =
    '<span class="ai-typing-dot"></span><span class="ai-typing-dot"></span><span class="ai-typing-dot"></span>' +
    '<span style="font-size:0.8rem;color:var(--text-muted);margin-left:0.4rem;">Giám khảo AI đang đánh giá lập luận...</span>';
  msgEl.appendChild(el);
  msgEl.scrollTop = msgEl.scrollHeight;
}

function getActiveRealLessonIdForViva() {
  const activeId = getActiveTutorLessonId();
  if (activeId && activeId !== FREE_CHAT_CONTEXT_ID && LESSONS_DATA[activeId]) {
    return activeId;
  }
  if (currentLessonId && LESSONS_DATA[currentLessonId]) {
    return currentLessonId;
  }
  return getLessonKeys()[0] || "ch1-bai1";
}

function resetSocraticVivaStateForLesson(lessonId) {
  socraticVivaState.lessonId = (lessonId && lessonId !== FREE_CHAT_CONTEXT_ID) ? lessonId : getActiveRealLessonIdForViva();
  socraticVivaState.turnNumber = 1;
  socraticVivaState.isFinished = false;
  socraticVivaState.isSending = false;
  socraticVivaState.history = [];
  socraticVivaState.transcript = [];
  socraticVivaState.finalResult = null;
}

async function startSocraticVivaSession() {
  if (socraticVivaState.isSending) return;
  resetSocraticVivaStateForLesson(socraticVivaState.lessonId || getActiveRealLessonIdForViva());
  socraticVivaState.isSending = true;
  renderSocraticVivaTranscript();
  showSocraticVivaTyping();

  try {
    const resp = await callServerlessAiEndpoint({
      mode: "socratic_viva",
      lessonId: socraticVivaState.lessonId,
      studentMajor: activeStudentMajor,
      history: []
    });

    const result = resp && resp.result ? resp.result : {};
    socraticVivaState.turnNumber = Number(result.turnNumber) || 1;
    socraticVivaState.isFinished = Boolean(result.isFinished);
    const msgText = String(result.examinerMessage || "").trim();

    socraticVivaState.history.push({ role: "model", text: msgText });
    socraticVivaState.transcript.push({
      speaker: "examiner",
      turnNumber: socraticVivaState.turnNumber,
      isFinished: socraticVivaState.isFinished,
      text: msgText,
      hintOrCritique: String(result.hintOrCritique || "").trim()
    });
  } catch (err) {
    console.error("[Socratic Viva Start Error]", err);
    socraticVivaState.transcript.push({
      speaker: "examiner",
      turnNumber: 1,
      isFinished: false,
      text: "⚠ " + (err && err.message ? err.message : "Chưa thể khởi tạo phiên vấn đáp lúc này. Hãy bấm nút ↻ để thử lại."),
      hintOrCritique: ""
    });
  } finally {
    socraticVivaState.isSending = false;
    renderSocraticVivaTranscript();
    const inputEl = document.getElementById("socratic-viva-input");
    if (inputEl && !socraticVivaState.isFinished) {
      setTimeout(function () { inputEl.focus(); }, 60);
    }
  }
}

async function submitSocraticVivaReply(rawReply) {
  const trimmed = String(rawReply || "").trim();
  if (!trimmed || socraticVivaState.isSending || socraticVivaState.isFinished) return;

  const inputEl = document.getElementById("socratic-viva-input");
  if (inputEl) inputEl.value = "";

  const historyBeforeReply = socraticVivaState.history.slice();
  socraticVivaState.transcript.push({
    speaker: "student",
    text: trimmed
  });
  socraticVivaState.isSending = true;
  renderSocraticVivaTranscript();
  showSocraticVivaTyping();

  try {
    const resp = await callServerlessAiEndpoint({
      mode: "socratic_viva",
      lessonId: socraticVivaState.lessonId,
      studentMajor: activeStudentMajor,
      history: historyBeforeReply,
      studentReply: trimmed,
      turnNumber: socraticVivaState.turnNumber
    });

    const result = resp && resp.result ? resp.result : {};
    const msgText = String(result.examinerMessage || "").trim();
    socraticVivaState.turnNumber = Number(result.turnNumber) || (socraticVivaState.turnNumber + 1);
    socraticVivaState.isFinished = Boolean(result.isFinished);

    socraticVivaState.history.push({ role: "user", text: trimmed });
    socraticVivaState.history.push({ role: "model", text: msgText });

    socraticVivaState.transcript.push({
      speaker: "examiner",
      turnNumber: socraticVivaState.turnNumber,
      isFinished: socraticVivaState.isFinished,
      text: msgText,
      hintOrCritique: String(result.hintOrCritique || "").trim()
    });

    if (socraticVivaState.isFinished) {
      socraticVivaState.finalResult = result;
      await recordStudyActivityForStreak("lesson", 1);
      const scoreVal = typeof result.finalScore10 === "number" ? result.finalScore10.toFixed(1) : "0.0";
      showFriendlyBanner("🎙️ Hoàn thành vấn đáp Socratic! Điểm bảo vệ: " + scoreVal + "/10.", "success", 4500);
    }
  } catch (err) {
    console.error("[Socratic Viva Reply Error]", err);
    socraticVivaState.transcript.push({
      speaker: "examiner",
      turnNumber: socraticVivaState.turnNumber,
      isFinished: false,
      text: "⚠ " + (err && err.message ? err.message : "Lỗi kết nối Giám khảo AI, vui lòng gửi lại câu trả lời."),
      hintOrCritique: ""
    });
  } finally {
    socraticVivaState.isSending = false;
    renderSocraticVivaTranscript();
    if (inputEl && !socraticVivaState.isFinished) {
      setTimeout(function () { inputEl.focus(); }, 60);
    }
  }
}

function openSocraticVivaModal() {
  const backdropEl = document.getElementById("socratic-viva-backdrop");
  const modalEl = document.getElementById("socratic-viva-modal");
  const targetLessonId = getActiveRealLessonIdForViva();

  socraticVivaState.isOpen = true;
  if (backdropEl) {
    backdropEl.classList.add("is-open");
    backdropEl.setAttribute("aria-hidden", "false");
  }
  if (modalEl) {
    modalEl.classList.add("is-open");
    modalEl.setAttribute("aria-hidden", "false");
  }

  if (socraticVivaState.lessonId !== targetLessonId || socraticVivaState.transcript.length === 0) {
    socraticVivaState.lessonId = targetLessonId;
    startSocraticVivaSession();
  } else {
    renderSocraticVivaTranscript();
  }
}

function closeSocraticVivaModal() {
  socraticVivaState.isOpen = false;
  const backdropEl = document.getElementById("socratic-viva-backdrop");
  const modalEl = document.getElementById("socratic-viva-modal");
  if (backdropEl) {
    backdropEl.classList.remove("is-open");
    backdropEl.setAttribute("aria-hidden", "true");
  }
  if (modalEl) {
    modalEl.classList.remove("is-open");
    modalEl.setAttribute("aria-hidden", "true");
  }
}

/* ============================================================================
   TÍNH NĂNG 9: SINH BÀI TẬP & FLASHCARD THÍCH ỨNG (mode: "adaptive_drill")
   ============================================================================ */

function renderAdaptiveQuizDrillSection() {
  const secEl = document.getElementById("adaptive-quiz-drill-section");
  const listEl = document.getElementById("adaptive-quiz-drill-list");
  const scoreEl = document.getElementById("adaptive-quiz-drill-score");
  const metaEl = document.getElementById("adaptive-quiz-drill-meta");
  if (!secEl || !listEl) return;

  secEl.classList.toggle("is-visible", adaptiveQuizDrillState.isVisible);
  if (!adaptiveQuizDrillState.isVisible) return;

  if (metaEl && adaptiveQuizDrillState.metaText) {
    metaEl.textContent = adaptiveQuizDrillState.metaText;
  }

  const qs = adaptiveQuizDrillState.questions || [];
  const correctCount = qs.filter(function (q) {
    const chk = adaptiveQuizDrillState.checkedResults[q.id];
    return chk && chk.isCorrect;
  }).length;
  if (scoreEl) {
    scoreEl.textContent = correctCount + " / " + qs.length + " đúng";
  }

  if (adaptiveQuizDrillState.isGenerating) {
    listEl.innerHTML =
      '<div class="quiz-empty-state-card">' +
        '<div class="quiz-empty-state-icon" aria-hidden="true">⏳</div>' +
        '<h3 style="font-size:1rem;font-weight:700;color:var(--color-primary);margin-bottom:0.35rem;">AI đang biên soạn 5 câu hỏi tình huống biến thể...</h3>' +
        '<p style="font-size:0.86rem;color:var(--text-secondary);">Hệ thống đang chuyển hóa lỗi sai của bạn thành các tình huống thực tiễn mới để tránh học vẹt.</p>' +
      '</div>';
    return;
  }

  if (qs.length === 0) {
    listEl.innerHTML = "";
    return;
  }

  const optKeys = ["A", "B", "C", "D"];
  listEl.innerHTML = qs.map(function (q, idx) {
    const selected = adaptiveQuizDrillState.selectedAnswers[q.id] || null;
    const checked = adaptiveQuizDrillState.checkedResults[q.id] || null;
    const isChecked = Boolean(checked);
    const cardState = isChecked ? (checked.isCorrect ? " is-checked-correct" : " is-checked-wrong") : "";

    const optsHtml = optKeys.map(function (k) {
      const optText = q.options && q.options[k] ? q.options[k] : "";
      if (!optText) return "";
      let cls = "";
      if (isChecked) {
        if (k === q.correctAnswer) cls = " is-correct";
        else if (k === checked.chosen && !checked.isCorrect) cls = " is-wrong";
      } else if (selected === k) {
        cls = " is-selected";
      }
      return (
        '<button type="button" class="quiz-option-btn' + cls + '"' +
          ' data-drill-action="select-option"' +
          ' data-drill-q-id="' + escapeHtml(q.id) + '"' +
          ' data-drill-opt="' + k + '"' +
          (isChecked ? " disabled" : "") + '>' +
          '<span class="quiz-option-key">' + k + '</span>' +
          '<span class="quiz-option-content">' + escapeHtml(optText) + '</span>' +
        '</button>'
      );
    }).join("");

    const feedbackHtml = isChecked
      ? (checked.isCorrect
          ? '<span class="quiz-feedback-status status-correct">✓ Chính xác! Bạn đã nắm chắc bản chất khái niệm này.</span>'
          : '<span class="quiz-feedback-status status-wrong">✕ Bạn chọn ' + escapeHtml(checked.chosen) + ' — Đáp án đúng là ' + escapeHtml(q.correctAnswer) + '.</span>')
      : '<span class="quiz-feedback-status">' +
          (selected
            ? ('Đã chọn ' + selected + ' — Ấn "Kiểm tra"')
            : (userSettings.instantQuizCheck ? '⚡ Chọn 1 phương án để chấm đúng/sai ngay' : 'Chọn 1 phương án và ấn "Kiểm tra"')) +
        '</span>';

    const expItemsHtml = optKeys.map(function (k) {
      const reason = q.optionExplanations && q.optionExplanations[k] ? q.optionExplanations[k] : "";
      if (!reason) return "";
      const isRightOpt = k === q.correctAnswer;
      return '<div class="explanation-option-item ' + (isRightOpt ? "explain-correct" : "explain-wrong") + '"><strong>Phương án ' + k + ':</strong> ' + escapeHtml(reason) + '</div>';
    }).join("");

    return (
      '<article class="quiz-card' + cardState + '">' +
        '<div class="quiz-card-meta">' +
          '<span class="quiz-question-number">Câu biến thể ' + String(idx + 1).padStart(2, "0") + '</span>' +
          '<span class="quiz-topic-tag">✨ ' + escapeHtml(q.topic || "Ôn tập thích ứng") + '</span>' +
        '</div>' +
        '<h3 class="quiz-question-title">' + escapeHtml(q.question) + '</h3>' +
        '<div class="quiz-options-grid" role="radiogroup">' + optsHtml + '</div>' +
        '<div class="quiz-action-bar">' +
          feedbackHtml +
          '<div>' +
            (isChecked
              ? '<button type="button" class="btn btn-secondary btn-sm" data-drill-action="retry-question" data-drill-q-id="' + escapeHtml(q.id) + '">Làm lại</button>'
              : ((userSettings.instantQuizCheck && !selected)
                  ? '<span class="quiz-instant-mode-pill">⚡ Chấm ngay</span>'
                  : '<button type="button" class="btn btn-primary btn-sm" data-drill-action="check-answer" data-drill-q-id="' + escapeHtml(q.id) + '">Kiểm tra</button>')) +
          '</div>' +
        '</div>' +
        '<div class="quiz-explanation-panel' + (isChecked ? " is-visible" : "") + '">' +
          '<div class="explanation-header"><span>Phân tích bản chất tình huống biến thể</span></div>' +
          '<p class="explanation-general-text">' + escapeHtml(q.generalExplanation || "") + '</p>' +
          '<div class="explanation-breakdown-list">' + expItemsHtml + '</div>' +
        '</div>' +
      '</article>'
    );
  }).join("");
}

async function generateAdaptiveQuizDrill() {
  if (adaptiveQuizDrillState.isGenerating) return;

  const btn = document.getElementById("ai-generate-quiz-drill-btn");
  const regenBtn = document.getElementById("adaptive-quiz-drill-regen-btn");
  const mistakeIds = Array.from(mistakeQuestionIds).slice(-5);

  const weakTopics = [];
  mistakeIds.forEach(function (id) {
    const q = ALL_QUIZ_QUESTIONS.find(function (item) { return item.id === id; });
    if (q && q.topic && !weakTopics.includes(q.topic)) {
      weakTopics.push(q.topic);
    }
  });

  adaptiveQuizDrillState.isVisible = true;
  adaptiveQuizDrillState.isGenerating = true;
  adaptiveQuizDrillState.questions = [];
  adaptiveQuizDrillState.selectedAnswers = {};
  adaptiveQuizDrillState.checkedResults = {};
  adaptiveQuizDrillState.metaText = mistakeIds.length > 0
    ? ("Nhắm vào " + mistakeIds.length + " câu hay làm sai gần nhất" + (weakTopics.length > 0 ? (" (" + weakTopics.slice(0, 3).join(", ") + ")") : ""))
    : "Đang sinh bộ câu hỏi tình huống trọng tâm theo chuyên ngành của bạn";

  if (btn) btn.disabled = true;
  if (regenBtn) regenBtn.disabled = true;
  renderAdaptiveQuizDrillSection();

  const secEl = document.getElementById("adaptive-quiz-drill-section");
  if (secEl && typeof secEl.scrollIntoView === "function") {
    secEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  try {
    const res = await callServerlessAiEndpoint({
      mode: "adaptive_drill",
      drillType: "quiz",
      mistakeIds: mistakeIds,
      weakTopics: weakTopics,
      missingKeywords: essayMissingKeywordsHistory.slice(-6),
      chapterFilter: currentQuizChapterFilter,
      studentMajor: activeStudentMajor
    });

    adaptiveQuizDrillState.questions = Array.isArray(res.items) ? res.items : [];
    showFriendlyBanner("✨ Đã sinh xong 5 câu luyện tập biến thể mới!", "success", 3500);
  } catch (err) {
    console.error("[Adaptive Quiz Drill Error]", err);
    adaptiveQuizDrillState.isVisible = false;
    showFriendlyBanner("⚠ " + (err && err.message ? err.message : "Chưa thể sinh bộ câu hỏi biến thể lúc này."), "warning");
  } finally {
    adaptiveQuizDrillState.isGenerating = false;
    if (btn) btn.disabled = false;
    if (regenBtn) regenBtn.disabled = false;
    renderAdaptiveQuizDrillSection();
  }
}

async function generateAdaptiveFlashcardsDrill() {
  const btn = document.getElementById("ai-generate-fc-drill-btn");
  if (!btn || btn.disabled) return;

  const originalLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "⏳ AI đang tạo thẻ ôn điểm yếu...";

  const mistakeIds = Array.from(mistakeQuestionIds).slice(-5);
  const weakTopics = [];
  mistakeIds.forEach(function (id) {
    const q = ALL_QUIZ_QUESTIONS.find(function (item) { return item.id === id; });
    if (q && q.topic && !weakTopics.includes(q.topic)) {
      weakTopics.push(q.topic);
    }
  });

  try {
    const res = await callServerlessAiEndpoint({
      mode: "adaptive_drill",
      drillType: "flashcards",
      mistakeIds: mistakeIds,
      weakTopics: weakTopics,
      missingKeywords: essayMissingKeywordsHistory.slice(-8),
      studentMajor: activeStudentMajor
    });

    const newItems = (Array.isArray(res.items) ? res.items : []).map(function (item) {
      return {
        id: item.id,
        chapterId: "ai_weakness",
        chapter: "✨ AI ôn điểm yếu",
        front: item.term,
        term: item.term,
        definition: item.definition,
        methodology: item.methodology,
        isAiGenerated: true
      };
    });

    if (newItems.length > 0) {
      const prevCount = ALL_FLASHCARDS.length + aiGeneratedFlashcards.length;
      aiGeneratedFlashcards = aiGeneratedFlashcards.concat(newItems).slice(-25);
      persistAiFlashcardsForUser();

      fcChapterFilter = "all";
      document.querySelectorAll(".fc-chap-filter-btn").forEach(function (b) {
        const isAll = b.getAttribute("data-fc-chapter") === "all";
        b.className = isAll ? "btn btn-primary btn-sm fc-chap-filter-btn" : "btn btn-secondary btn-sm fc-chap-filter-btn";
      });

      rebuildFlashcardsDeck(false);
      const jumpIdx = fcFilteredList.findIndex(function (c) { return c.id === newItems[0].id; });
      if (jumpIdx !== -1) {
        fcCurrentIndex = jumpIdx;
      } else if (prevCount < fcFilteredList.length) {
        fcCurrentIndex = prevCount;
      }
      fcIsFlipped = false;
      renderActiveFlashcard();

      showFriendlyBanner("✨ Đã tạo " + newItems.length + " thẻ ghi nhớ mới từ lỗ hổng kiến thức và trộn vào bộ thẻ!", "success", 4000);
    }
  } catch (err) {
    console.error("[Adaptive Flashcards Error]", err);
    showFriendlyBanner("⚠ " + (err && err.message ? err.message : "Chưa thể tạo thẻ ghi nhớ AI lúc này."), "warning");
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

/* ============================================================================
   ONBOARDING PLACEMENT KIỂU CHESS.COM & LỘ TRÌNH KHÓA MỀM 3 CHƯƠNG
   Lưu tại localStorage ("triethoc_progression_state") & Firestore (users/{uid}/learning_data/progression)
   ============================================================================ */

function getChapterNumber(chapterIdOrNum) {
  if (typeof chapterIdOrNum === "number") {
    return Math.min(3, Math.max(1, Math.round(chapterIdOrNum)));
  }
  const s = String(chapterIdOrNum || "").toLowerCase().trim();
  if (s === "chuong_3" || s === "ch3" || s === "3") return 3;
  if (s === "chuong_2" || s === "ch2" || s === "2") return 2;
  return 1;
}

function getChapterIdByNum(num) {
  const n = getChapterNumber(num);
  if (n === 3) return "chuong_3";
  if (n === 2) return "chuong_2";
  return "chuong_1";
}

function normalizeProgressionState(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const allowedLevels = ["ch1", "ch2", "all"];
  const startingLevel = allowedLevels.indexOf(src.startingLevel) !== -1 ? src.startingLevel : "ch1";
  const parsedMax = parseInt(src.unlockedMaxChapter, 10);
  const defaultMax = startingLevel === "all" ? 3 : (startingLevel === "ch2" ? 2 : 1);
  const unlockedMaxChapter = Number.isFinite(parsedMax)
    ? Math.min(3, Math.max(1, parsedMax))
    : defaultMax;
  const rawBypassed = Array.isArray(src.bypassedChapters) ? src.bypassedChapters : [];
  const bypassedChapters = Array.from(
    new Set(
      rawBypassed.filter(function (ch) {
        return ch === "chuong_2" || ch === "chuong_3";
      })
    )
  );
  return {
    initialized: Boolean(src.initialized),
    startingLevel: startingLevel,
    unlockedMaxChapter: unlockedMaxChapter,
    bypassedChapters: bypassedChapters,
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : "",
    diagnosticResult: (src.diagnosticResult && typeof src.diagnosticResult === "object")
      ? src.diagnosticResult
      : null
  };
}

function readLocalProgressionState(uid) {
  try {
    const primaryRaw = localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (primaryRaw) {
      const parsed = JSON.parse(primaryRaw);
      if (parsed && typeof parsed === "object") {
        if (!uid || !parsed.uid || parsed.uid === uid) {
          return normalizeProgressionState(parsed);
        }
      }
    }
    if (uid) {
      const scopedRaw = localStorage.getItem(PROGRESSION_SCOPED_PREFIX + uid);
      if (scopedRaw) {
        const scopedParsed = JSON.parse(scopedRaw);
        if (scopedParsed && typeof scopedParsed === "object") {
          return normalizeProgressionState(scopedParsed);
        }
      }
    }
  } catch (err) {
    console.error("[Progression] Không thể đọc trạng thái từ localStorage:", err);
  }
  return null;
}

function writeLocalProgressionState(uid, stateObj) {
  const normalized = normalizeProgressionState(stateObj);
  const payload = Object.assign({ uid: uid || "" }, normalized);
  try {
    localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(payload));
    if (uid) {
      localStorage.setItem(PROGRESSION_SCOPED_PREFIX + uid, JSON.stringify(payload));
    }
  } catch (err) {
    console.error("[Progression] Không thể lưu trạng thái vào localStorage:", err);
  }
}

async function persistProgressionState() {
  progressionState = normalizeProgressionState(
    Object.assign({}, progressionState, { updatedAt: new Date().toISOString() })
  );
  const uid = activeStudentUser && activeStudentUser.uid ? activeStudentUser.uid : "";
  writeLocalProgressionState(uid, progressionState);
  if (uid) {
    await saveProgressionStateToFirestore(uid, progressionState);
  }
}

async function loadProgressionStateForUser(uid) {
  progressionState = normalizeProgressionState({
    initialized: false,
    startingLevel: "ch1",
    unlockedMaxChapter: 1,
    bypassedChapters: [],
    updatedAt: ""
  });

  const localState = readLocalProgressionState(uid);
  if (localState) {
    progressionState = localState;
  }

  if (!uid) return progressionState;

  const remoteState = await loadProgressionStateFromFirestore(uid);
  if (remoteState) {
    if (!localState) {
      progressionState = remoteState;
    } else {
      const localTs = localState.updatedAt ? Date.parse(localState.updatedAt) || 0 : 0;
      const remoteTs = remoteState.updatedAt ? Date.parse(remoteState.updatedAt) || 0 : 0;
      if (remoteTs > localTs) {
        progressionState = remoteState;
      } else if (remoteTs === localTs && remoteState.initialized && !localState.initialized) {
        progressionState = remoteState;
      } else if (localTs > remoteTs && localState.initialized) {
        await saveProgressionStateToFirestore(uid, localState);
      }
    }
    writeLocalProgressionState(uid, progressionState);
  } else if (localState && localState.initialized) {
    await saveProgressionStateToFirestore(uid, localState);
  }

  return progressionState;
}

function getChapterMasteryMetrics(chapterId) {
  const chapNum = getChapterNumber(chapterId);
  const chapId = getChapterIdByNum(chapNum);
  const lessonKeys = getLessonKeys().filter(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === chapId;
  });
  const totalLessons = lessonKeys.length || (chapNum === 1 ? 2 : (chapNum === 2 ? 3 : 5));
  const completedCount = lessonKeys.filter(function (k) {
    return completedLessons.has(k);
  }).length;
  const isTheoryComplete = totalLessons > 0 && completedCount >= totalLessons;

  const chapterQuestions = ALL_QUIZ_QUESTIONS.filter(function (q) {
    return extractChapterIdAutomatically(q) === chapId;
  });
  const totalQ = chapterQuestions.length || 15;
  const liveCorrect = chapterQuestions.filter(function (q) {
    return quizAppState.checkedResults[q.id] && quizAppState.checkedResults[q.id].isCorrect;
  }).length;
  const liveScore10 = Math.round((liveCorrect / totalQ) * 100) / 10;

  const docData = (studentProgressMap && studentProgressMap[chapId]) ? studentProgressMap[chapId] : {};
  const remoteHighest = Number(docData.highestScore) || 0;
  const remoteLast = Number(docData.lastScore) || 0;
  const bestScore10 = Math.round(Math.max(remoteHighest, remoteLast, liveScore10) * 10) / 10;
  const isQuizPassed = bestScore10 >= 6.0;

  return {
    chapterId: chapId,
    chapterNum: chapNum,
    completedCount: completedCount,
    totalLessons: totalLessons,
    isTheoryComplete: isTheoryComplete,
    bestScore10: bestScore10,
    liveCorrect: liveCorrect,
    totalQ: totalQ,
    isQuizPassed: isQuizPassed,
    isChapterConquered: isTheoryComplete && isQuizPassed
  };
}

function isChapterUnlocked(chapterIdOrNum) {
  const chapNum = getChapterNumber(chapterIdOrNum);
  if (chapNum <= 1) return true;
  const chapId = getChapterIdByNum(chapNum);
  if (progressionState.unlockedMaxChapter >= chapNum) return true;
  if (progressionState.bypassedChapters.indexOf(chapId) !== -1) return true;
  if (chapNum === 2 && getChapterMasteryMetrics("chuong_1").isChapterConquered) return true;
  if (chapNum === 3 && getChapterMasteryMetrics("chuong_2").isChapterConquered) return true;
  return false;
}

function isLessonUnlocked(lessonId) {
  if (!lessonId || !LESSONS_DATA[lessonId]) return true;
  const chapId = resolveLessonChapterId(lessonId, LESSONS_DATA[lessonId]);
  return isChapterUnlocked(chapId);
}

function getSoftLockConditionText(chapterNum) {
  const prevNum = Math.max(1, getChapterNumber(chapterNum) - 1);
  return "Hoàn thành Chương " + prevNum + " & đạt ≥ 6.0đ trắc nghiệm để mở";
}

function detectLegacyUserProgression(uid) {
  let hasAnyHistory = completedLessons.size > 0;
  let maxChapterTouched = 1;

  completedLessons.forEach(function (lessonId) {
    const cNum = getChapterNumber(resolveLessonChapterId(lessonId, LESSONS_DATA[lessonId]));
    if (cNum > maxChapterTouched) maxChapterTouched = cNum;
  });

  Object.keys(studentProgressMap || {}).forEach(function (chapId) {
    const docData = studentProgressMap[chapId];
    if (!docData || typeof docData !== "object") return;
    const hasChapData =
      (Array.isArray(docData.completedLessons) && docData.completedLessons.length > 0) ||
      (Number(docData.attempts) || 0) > 0 ||
      (Number(docData.highestScore) || 0) > 0 ||
      (Number(docData.lastScore) || 0) > 0 ||
      (Number(docData.essayAttempts) || 0) > 0 ||
      (Number(docData.highestEssayScore) || 0) > 0;
    if (hasChapData) {
      hasAnyHistory = true;
      const cNum = getChapterNumber(chapId);
      if (cNum > maxChapterTouched) maxChapterTouched = cNum;
    }
  });

  Object.keys(quizAppState.checkedResults || {}).forEach(function (qId) {
    hasAnyHistory = true;
    const qObj = ALL_QUIZ_QUESTIONS.find(function (q) { return q.id === qId; });
    if (qObj) {
      const cNum = getChapterNumber(extractChapterIdAutomatically(qObj));
      if (cNum > maxChapterTouched) maxChapterTouched = cNum;
    }
  });

  if (lastReadingState && lastReadingState.lessonId && LESSONS_DATA[lastReadingState.lessonId]) {
    hasAnyHistory = true;
    const cNum = getChapterNumber(resolveLessonChapterId(lastReadingState.lessonId, LESSONS_DATA[lastReadingState.lessonId]));
    if (cNum > maxChapterTouched) maxChapterTouched = cNum;
  }

  if (uid && readLocalMockExamHistory(uid).length > 0) {
    hasAnyHistory = true;
    maxChapterTouched = 3;
  }

  if (Object.keys(fcMemoryMap || {}).length > 0) {
    hasAnyHistory = true;
  }

  if (!hasAnyHistory) return null;

  if (getChapterMasteryMetrics("chuong_2").isChapterConquered) {
    maxChapterTouched = Math.max(maxChapterTouched, 3);
  } else if (getChapterMasteryMetrics("chuong_1").isChapterConquered) {
    maxChapterTouched = Math.max(maxChapterTouched, 2);
  }

  const clampedMax = Math.min(3, Math.max(1, maxChapterTouched));
  const inferredLevel = clampedMax >= 3 ? "all" : (clampedMax === 2 ? "ch2" : "ch1");

  return {
    initialized: true,
    startingLevel: inferredLevel,
    unlockedMaxChapter: clampedMax,
    bypassedChapters: [],
    updatedAt: new Date().toISOString()
  };
}

function getPlacementSummaryLabel(stateObj) {
  const s = stateObj || progressionState;
  if (s.startingLevel === "all" || s.unlockedMaxChapter >= 3) {
    return "Xuất phát: Mở toàn bộ 3 Chương";
  }
  if (s.startingLevel === "ch2" || s.unlockedMaxChapter === 2) {
    return "Xuất phát: Chương 1 & Chương 2";
  }
  return "Xuất phát: Từ Chương 1";
}

function updateMockExamSoftLockBanner() {
  const bannerEl = document.getElementById("mock-exam-softlock-banner");
  const descEl = document.getElementById("mock-exam-softlock-desc");
  if (!bannerEl) return;

  const ch2Unlocked = isChapterUnlocked("chuong_2");
  const ch3Unlocked = isChapterUnlocked("chuong_3");
  const isAllUnlocked = ch2Unlocked && ch3Unlocked;

  bannerEl.classList.toggle("is-visible", !isAllUnlocked);
  if (!isAllUnlocked && descEl) {
    const lockedNames = [];
    if (!ch2Unlocked) lockedNames.push("Chương 2");
    if (!ch3Unlocked) lockedNames.push("Chương 3");
    descEl.textContent =
      "Đề thi thử tổng hợp bao quát cả 3 chương (" +
      lockedNames.join(" & ") +
      " đang khóa mềm). Bạn nên mở khóa đủ 3 chương trước khi thi thử, hoặc bấm mở khóa nhanh nếu cần thi ngay.";
  }
}

function refreshProgressionUI() {
  renderOverviewPathwayCards();
  renderRoadmapChapters();
  syncHorizontalLessonToolbar(currentLessonId);
  updateMockExamSoftLockBanner();

  const levelPill = document.getElementById("roadmap-placement-level-pill");
  if (levelPill) {
    levelPill.textContent = getPlacementSummaryLabel(progressionState);
  }

  document.querySelectorAll(".placement-level-card").forEach(function (card) {
    const cardLevel = card.getAttribute("data-placement-level");
    card.classList.toggle("is-current-level", progressionState.initialized && cardLevel === progressionState.startingLevel);
  });

  renderCuPhiCompanionWidgets();
}

async function reconcileProgressionAfterBootstrap(uid) {
  let changed = false;

  if (!progressionState.initialized) {
    const legacyDetected = detectLegacyUserProgression(uid);
    if (legacyDetected) {
      progressionState = legacyDetected;
      changed = true;
    }
  }

  if (progressionState.unlockedMaxChapter < 2 && getChapterMasteryMetrics("chuong_1").isChapterConquered) {
    progressionState.unlockedMaxChapter = 2;
    progressionState.initialized = true;
    changed = true;
  }
  if (progressionState.unlockedMaxChapter < 3 && getChapterMasteryMetrics("chuong_2").isChapterConquered) {
    progressionState.unlockedMaxChapter = 3;
    progressionState.initialized = true;
    changed = true;
  }

  if (currentLessonId && !isLessonUnlocked(currentLessonId)) {
    const keys = getLessonKeys();
    const firstUnlocked = keys.find(function (k) { return isLessonUnlocked(k); });
    if (firstUnlocked) {
      currentLessonId = firstUnlocked;
    }
  }

  if (changed) {
    await persistProgressionState();
  }

  refreshProgressionUI();

  if (!progressionState.initialized) {
    openPlacementOnboardingModal({ isFirstTime: true });
  }
}

function closeChapterUnlockCelebration() {
  const el = document.getElementById("chapter-unlock-celebration");
  if (el) {
    el.classList.remove("is-open");
    el.setAttribute("aria-hidden", "true");
  }
  if (celebrationAutoHideTimer !== null) {
    clearTimeout(celebrationAutoHideTimer);
    celebrationAutoHideTimer = null;
  }
}

function showChapterUnlockCelebration(conqueredNum, unlockedNum) {
  const bannerEl = document.getElementById("chapter-unlock-celebration");
  const msgEl = document.getElementById("chapter-unlock-message");
  const goBtn = document.getElementById("chapter-unlock-go-btn");

  const msg = "🎉 Chúc mừng! Bạn đã chinh phục xong Chương " + conqueredNum + " và mở khóa Chương " + unlockedNum + "!";
  const targetChapId = getChapterIdByNum(unlockedNum);
  const chapLesson = getLessonKeys().find(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === targetChapId;
  });
  celebrationTargetLessonId = chapLesson || "";

  if (msgEl) msgEl.textContent = msg;
  if (goBtn) goBtn.textContent = "Học Chương " + unlockedNum + " →";

  if (bannerEl) {
    bannerEl.classList.add("is-open");
    bannerEl.setAttribute("aria-hidden", "false");
    if (celebrationAutoHideTimer !== null) {
      clearTimeout(celebrationAutoHideTimer);
    }
    celebrationAutoHideTimer = setTimeout(function () {
      closeChapterUnlockCelebration();
    }, 9000);
  }

  showFriendlyBanner(msg, "success", 7000);
}

async function checkAndTriggerAutoChapterUnlock(sourceChapterId) {
  const chapNum = getChapterNumber(sourceChapterId);
  if (chapNum === 1 && progressionState.unlockedMaxChapter < 2 && getChapterMasteryMetrics("chuong_1").isChapterConquered) {
    progressionState.unlockedMaxChapter = 2;
    progressionState.initialized = true;
    await persistProgressionState();
    refreshProgressionUI();
    showChapterUnlockCelebration(1, 2);
  } else if (chapNum === 2 && progressionState.unlockedMaxChapter < 3 && getChapterMasteryMetrics("chuong_2").isChapterConquered) {
    progressionState.unlockedMaxChapter = 3;
    progressionState.initialized = true;
    await persistProgressionState();
    refreshProgressionUI();
    showChapterUnlockCelebration(2, 3);
  }
}

function getFirstUnlockedIncompleteLesson(preferredChapterId) {
  const keys = getLessonKeys();
  if (preferredChapterId) {
    const inPreferred = keys.find(function (k) {
      return resolveLessonChapterId(k, LESSONS_DATA[k]) === preferredChapterId &&
        isLessonUnlocked(k) &&
        !completedLessons.has(k);
    });
    if (inPreferred) return inPreferred;
  }

  const anyUnlockedIncomplete = keys.find(function (k) {
    return isLessonUnlocked(k) && !completedLessons.has(k);
  });
  if (anyUnlockedIncomplete) return anyUnlockedIncomplete;

  if (preferredChapterId) {
    const firstInPreferred = keys.find(function (k) {
      return resolveLessonChapterId(k, LESSONS_DATA[k]) === preferredChapterId && isLessonUnlocked(k);
    });
    if (firstInPreferred) return firstInPreferred;
  }

  return keys.find(function (k) { return isLessonUnlocked(k); }) || keys[0] || "";
}

function openSoftLockModal(targetLessonId, options) {
  const opts = options || {};
  const lessonObj = targetLessonId ? LESSONS_DATA[targetLessonId] : null;
  const targetChapId = opts.targetChapterId ||
    (lessonObj ? resolveLessonChapterId(targetLessonId, lessonObj) : "chuong_2");
  const targetNum = getChapterNumber(targetChapId);
  const prereqNum = Math.max(1, targetNum - 1);
  const prereqChapId = getChapterIdByNum(prereqNum);
  const metrics = getChapterMasteryMetrics(prereqChapId);

  const titleEl = document.getElementById("soft-lock-modal-title");
  const subtitleEl = document.getElementById("soft-lock-modal-subtitle");
  const summaryEl = document.getElementById("soft-lock-progress-summary");
  const theoryLabelEl = document.getElementById("soft-lock-theory-label");
  const theoryValEl = document.getElementById("soft-lock-theory-value");
  const theoryBarEl = document.getElementById("soft-lock-theory-bar");
  const quizLabelEl = document.getElementById("soft-lock-quiz-label");
  const quizValEl = document.getElementById("soft-lock-quiz-value");
  const quizBarEl = document.getElementById("soft-lock-quiz-bar");
  const returnBtn = document.getElementById("soft-lock-return-btn");

  const lessonTitleText = lessonObj && lessonObj.title ? (' ("' + lessonObj.title + '")') : "";

  if (titleEl) {
    titleEl.textContent = "Chương " + targetNum + " đang ở trạng thái Khóa mềm";
  }
  if (subtitleEl) {
    subtitleEl.textContent =
      "Để mở khóa Chương " + targetNum + lessonTitleText + " theo lộ trình chuẩn, hãy hoàn thành hết " +
      metrics.totalLessons + " chuyên đề lý thuyết và đạt ≥ 6.0đ trắc nghiệm Chương " + prereqNum + ".";
  }
  if (summaryEl) {
    summaryEl.textContent =
      "Lý thuyết: " + metrics.completedCount + "/" + metrics.totalLessons +
      " bài • Trắc nghiệm: " + metrics.bestScore10.toFixed(1) + "/6.0đ";
  }

  const theoryPct = metrics.totalLessons > 0
    ? Math.min(100, Math.round((metrics.completedCount / metrics.totalLessons) * 100))
    : 0;
  const quizPct = Math.min(100, Math.round((metrics.bestScore10 / 6.0) * 100));

  if (theoryLabelEl) theoryLabelEl.textContent = "📖 Lý thuyết Chương " + prereqNum;
  if (theoryValEl) {
    theoryValEl.textContent = metrics.completedCount + " / " + metrics.totalLessons + " bài" +
      (metrics.isTheoryComplete ? " ✓" : "");
  }
  if (theoryBarEl) {
    theoryBarEl.style.width = theoryPct + "%";
    theoryBarEl.classList.toggle("is-met", metrics.isTheoryComplete);
  }

  if (quizLabelEl) quizLabelEl.textContent = "📝 Điểm trắc nghiệm Chương " + prereqNum;
  if (quizValEl) {
    quizValEl.textContent = metrics.bestScore10.toFixed(1) + " / 6.0đ" +
      (metrics.isQuizPassed ? " ✓" : "");
  }
  if (quizBarEl) {
    quizBarEl.style.width = quizPct + "%";
    quizBarEl.classList.toggle("is-met", metrics.isQuizPassed);
  }

  if (returnBtn) {
    if (metrics.isTheoryComplete && !metrics.isQuizPassed) {
      returnBtn.textContent = "Làm trắc nghiệm Chương " + prereqNum + " để mở khóa";
    } else {
      returnBtn.textContent = "Quay lại học tiếp Chương đang mở";
    }
  }

  softLockModalContext = {
    isOpen: true,
    targetChapterId: targetChapId,
    targetLessonId: targetLessonId || "",
    onBypassAction: typeof opts.onBypassAction === "function" ? opts.onBypassAction : null
  };

  const backdrop = document.getElementById("soft-lock-backdrop");
  const modal = document.getElementById("soft-lock-modal");
  if (backdrop) {
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
  }
  if (modal) {
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
  }
}

function closeSoftLockModal() {
  softLockModalContext.isOpen = false;
  const backdrop = document.getElementById("soft-lock-backdrop");
  const modal = document.getElementById("soft-lock-modal");
  if (backdrop) {
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");
  }
  if (modal) {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
  }
}

function handleSoftLockReturnToOpenChapter() {
  const targetNum = getChapterNumber(softLockModalContext.targetChapterId);
  const prereqChapId = getChapterIdByNum(Math.max(1, targetNum - 1));
  const metrics = getChapterMasteryMetrics(prereqChapId);
  closeSoftLockModal();

  if (isChapterUnlocked(prereqChapId) && metrics.isTheoryComplete && !metrics.isQuizPassed) {
    switchDashboardView("view-practice");
    switchPracticeMode("practice-pane-single");
    applyQuizChapterFilter(prereqChapId);
    showFriendlyBanner(
      "📝 Hãy làm thêm trắc nghiệm Chương " + metrics.chapterNum + " (đạt ≥ 6.0đ) để mở khóa Chương " + targetNum + "!",
      "info",
      4500
    );
    return;
  }

  const openLessonId = getFirstUnlockedIncompleteLesson(prereqChapId);
  if (openLessonId) {
    selectLesson(openLessonId);
    switchDashboardView("view-materials");
  }
}

async function handleSoftLockBypassChapter() {
  const chapId = softLockModalContext.targetChapterId;
  const targetLessonId = softLockModalContext.targetLessonId;
  const bypassCb = softLockModalContext.onBypassAction;

  if (chapId && progressionState.bypassedChapters.indexOf(chapId) === -1) {
    progressionState.bypassedChapters.push(chapId);
  }
  progressionState.initialized = true;
  closeSoftLockModal();
  await persistProgressionState();
  refreshProgressionUI();

  const chapNum = getChapterNumber(chapId);
  if (typeof bypassCb === "function") {
    bypassCb();
  } else if (targetLessonId && LESSONS_DATA[targetLessonId]) {
    selectLesson(targetLessonId);
    switchDashboardView("view-materials");
  }

  showFriendlyBanner(
    "🔓 Đã bỏ qua điều kiện và mở khóa học trước Chương " + chapNum + "!",
    "success",
    4500
  );
}

function attemptOpenLesson(lessonId, options) {
  const opts = options || {};
  const keys = getLessonKeys();
  const safeId = LESSONS_DATA[lessonId] ? lessonId : (keys[0] || "");
  if (!safeId) return;

  const executeOpen = function () {
    if (opts.switchView) {
      switchDashboardView("view-materials", { skipSlideRender: Boolean(opts.skipSlideRender) });
    }
    selectLesson(safeId, opts.selectOptions || {});
    if (typeof opts.onAfterOpen === "function") {
      opts.onAfterOpen(safeId);
    }
  };

  if (isLessonUnlocked(safeId)) {
    executeOpen();
    return;
  }

  if (typeof opts.onBlocked === "function") {
    opts.onBlocked();
  }
  openSoftLockModal(safeId, {
    targetChapterId: resolveLessonChapterId(safeId, LESSONS_DATA[safeId]),
    onBypassAction: executeOpen
  });
}

/* ============================================================================
   MODAL CHỌN XUẤT PHÁT ĐIỂM ĐẦU VÀO KIỂU CHESS.COM (CHẾ ĐỘ A & CHẾ ĐỘ B TOÀN TRANG)
   ============================================================================ */

function stopDiagnosticTimer() {
  if (placementModalState.timerInterval !== null) {
    clearInterval(placementModalState.timerInterval);
    placementModalState.timerInterval = null;
  }
}

function updateDiagnosticTimerUI() {
  const timerEl = document.getElementById("placement-diag-timer");
  if (!timerEl) return;
  timerEl.textContent = "⏱️ " + formatSecondsMMSS(placementModalState.remainingSec);
  timerEl.classList.toggle("is-urgent", placementModalState.isRunning && placementModalState.remainingSec <= 300);
}

function startDiagnosticCountdownTicker() {
  stopDiagnosticTimer();
  updateDiagnosticTimerUI();
  placementModalState.timerInterval = setInterval(function () {
    if (!placementModalState.isRunning) {
      stopDiagnosticTimer();
      return;
    }
    const secLeft = Math.max(0, Math.ceil((placementModalState.endTimeMs - Date.now()) / 1000));
    placementModalState.remainingSec = secLeft;
    updateDiagnosticTimerUI();

    if (secLeft <= 0) {
      stopDiagnosticTimer();
      showFriendlyBanner("⏰ Hết thời gian 45 phút! Hệ thống tự động nộp bài Test chẩn đoán.", "warning", 5000);
      submitPlacementDiagnostic(true);
    }
  }, 1000);
}

function persistDiagnosticDraftToSession() {
  if (!placementModalState.isRunning || placementModalState.submitted) return;
  const uid = activeStudentUser && activeStudentUser.uid ? activeStudentUser.uid : "";
  try {
    sessionStorage.setItem(
      DIAGNOSTIC_DRAFT_STORAGE_KEY,
      JSON.stringify({
        uid: uid,
        questionIds: (placementModalState.questions || []).map(function (q) { return q.id; }),
        answers: placementModalState.answers || {},
        flags: placementModalState.flags || {},
        startTimeMs: placementModalState.startTimeMs,
        endTimeMs: placementModalState.endTimeMs,
        activeIdx: placementModalState.activeIdx || 0
      })
    );
  } catch (err) {
    console.error("[Diagnostic Draft] Không thể lưu nháp bài test vào sessionStorage:", err);
  }
}

function clearDiagnosticDraftSession() {
  try {
    sessionStorage.removeItem(DIAGNOSTIC_DRAFT_STORAGE_KEY);
  } catch (e) {}
}

function tryRestoreDiagnosticDraftFromSession(uid) {
  if (!uid || !ALL_QUIZ_QUESTIONS || ALL_QUIZ_QUESTIONS.length === 0) return false;
  try {
    const raw = sessionStorage.getItem(DIAGNOSTIC_DRAFT_STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || (saved.uid && saved.uid !== uid) || !Array.isArray(saved.questionIds) || !saved.endTimeMs) {
      return false;
    }

    const remainSec = Math.floor((Number(saved.endTimeMs) - Date.now()) / 1000);
    if (remainSec <= 2) {
      clearDiagnosticDraftSession();
      return false;
    }

    const byId = {};
    ALL_QUIZ_QUESTIONS.forEach(function (q) { byId[q.id] = q; });
    const restoredQuestions = saved.questionIds.map(function (id) { return byId[id]; }).filter(Boolean);
    if (restoredQuestions.length === 0) return false;

    placementModalState.questions = restoredQuestions;
    placementModalState.answers = (saved.answers && typeof saved.answers === "object") ? saved.answers : {};
    placementModalState.flags = (saved.flags && typeof saved.flags === "object") ? saved.flags : {};
    placementModalState.startTimeMs = Number(saved.startTimeMs) || (Date.now() - 1000);
    placementModalState.endTimeMs = Number(saved.endTimeMs);
    placementModalState.remainingSec = remainSec;
    placementModalState.activeIdx = Number(saved.activeIdx) || 0;
    placementModalState.isRunning = true;
    placementModalState.submitted = false;
    placementModalState.result = null;
    placementModalState.aiReport = null;

    openPlacementOnboardingModal({ isFirstTime: !progressionState.initialized, initialMode: "diagnostic" });
    showFriendlyBanner(
      "⏱️ Đã khôi phục bài Test chẩn đoán 45 câu đang làm dở của bạn (còn " + formatSecondsMMSS(remainSec) + ")!",
      "info",
      4500
    );
    return true;
  } catch (err) {
    console.error("[Diagnostic Draft] Không thể khôi phục nháp bài test:", err);
    return false;
  }
}

function setDiagnosticDrawerOpen(isOpen) {
  const backdrop = document.getElementById("placement-diag-drawer-backdrop");
  const drawer = document.getElementById("placement-diag-bottom-drawer");
  if (backdrop) {
    backdrop.classList.toggle("is-open", Boolean(isOpen));
    backdrop.setAttribute("aria-hidden", isOpen ? "false" : "true");
  }
  if (drawer) {
    drawer.classList.toggle("is-open", Boolean(isOpen));
  }
}

function buildStratifiedDiagnosticQuestions() {
  const byChap = { chuong_1: [], chuong_2: [], chuong_3: [] };
  (ALL_QUIZ_QUESTIONS || []).forEach(function (q) {
    const cid = extractChapterIdAutomatically(q);
    if (byChap[cid]) byChap[cid].push(q);
  });

  return []
    .concat(shuffleArrayCopy(byChap.chuong_1).slice(0, 15))
    .concat(shuffleArrayCopy(byChap.chuong_2).slice(0, 15))
    .concat(shuffleArrayCopy(byChap.chuong_3).slice(0, 15));
}

function buildDiagnosticPaletteMarkup(questions) {
  const groups = [
    { label: "Chương 1 (Câu 1–15)", start: 0, end: 15 },
    { label: "Chương 2 (Câu 16–30)", start: 15, end: 30 },
    { label: "Chương 3 (Câu 31–45)", start: 30, end: questions.length }
  ];

  return groups.map(function (grp) {
    const slice = questions.slice(grp.start, grp.end);
    if (slice.length === 0) return "";
    const cellsHtml = slice.map(function (q, localIdx) {
      const idx = grp.start + localIdx;
      const isAnswered = Boolean(placementModalState.answers[q.id]);
      const isFlagged = Boolean(placementModalState.flags[q.id]);
      const isActive = idx === placementModalState.activeIdx;
      const cls = "diag-palette-cell" +
        (isAnswered ? " is-answered" : "") +
        (isFlagged ? " is-flagged" : "") +
        (isActive ? " is-active" : "");
      return '<button type="button" class="' + cls + '" data-diag-jump-idx="' + idx + '" title="Câu ' + (idx + 1) + '">' + (idx + 1) + '</button>';
    }).join("");

    return (
      '<div class="diag-palette-group">' +
        '<div class="diag-palette-group-title">' + grp.label + '</div>' +
        '<div class="diag-palette-grid">' + cellsHtml + '</div>' +
      '</div>'
    );
  }).join("");
}

function renderDiagnosticPalette() {
  const questions = placementModalState.questions || [];
  const total = questions.length || 45;
  const answeredCount = questions.filter(function (q) {
    return Boolean(placementModalState.answers[q.id]);
  }).length;
  const flaggedCount = questions.filter(function (q) {
    return Boolean(placementModalState.flags[q.id]);
  }).length;

  const progressEl = document.getElementById("placement-diag-progress");
  if (progressEl) {
    progressEl.textContent = "Đã làm: " + answeredCount + "/" + total + " câu";
  }
  const flaggedEl = document.getElementById("placement-diag-flagged-count");
  if (flaggedEl) {
    flaggedEl.textContent = String(flaggedCount);
  }
  const hintEl = document.getElementById("placement-diag-hint");
  if (hintEl && !placementModalState.submitted) {
    if (answeredCount >= total) {
      hintEl.className = "diag-exam-hint-bar";
      hintEl.textContent = "✓ Bạn đã hoàn thành đủ " + total + "/" + total + " câu! Hãy kiểm tra lại các câu cắm cờ (nếu có) rồi bấm Nộp bài & Đánh giá trình độ.";
    } else {
      hintEl.className = "diag-exam-hint-bar";
      hintEl.textContent = "Bài test gồm " + total + " câu bốc phân tầng đều 3 chương (15 câu/chương). Tiến độ nháp được tự động bảo lưu nếu tải lại trang.";
    }
  }

  const markup = buildDiagnosticPaletteMarkup(questions);
  const desktopBody = document.getElementById("placement-diag-palette-body");
  const drawerBody = document.getElementById("placement-diag-drawer-palette-body");
  if (desktopBody) desktopBody.innerHTML = markup;
  if (drawerBody) drawerBody.innerHTML = markup;
}

function renderDiagnosticQuestions() {
  const listEl = document.getElementById("placement-diag-questions-list");
  if (!listEl) return;

  const questions = placementModalState.questions || [];
  if (questions.length === 0) {
    listEl.innerHTML = '<div class="quiz-empty-state-card">Đang tải ngân hàng 45 câu hỏi chẩn đoán từ data.json...</div>';
    renderDiagnosticPalette();
    return;
  }

  const chapterDividerTitles = {
    0: { title: "PHẦN 1: CHƯƠNG 1 — TRIẾT HỌC VÀ VAI TRÒ TRONG ĐỜI SỐNG XÃ HỘI", sub: "15 câu (Câu 1 – 15)" },
    15: { title: "PHẦN 2: CHƯƠNG 2 — CHỦ NGHĨA DUY VẬT BIỆN CHỨNG", sub: "15 câu (Câu 16 – 30)" },
    30: { title: "PHẦN 3: CHƯƠNG 3 — CHỦ NGHĨA DUY VẬT LỊCH SỬ", sub: "15 câu (Câu 31 – 45)" }
  };

  listEl.innerHTML = questions.map(function (q, idx) {
    const dividerMeta = chapterDividerTitles[idx];
    const dividerHtml = dividerMeta
      ? '<div class="diag-chapter-divider"><span>' + dividerMeta.title + '</span><span>' + dividerMeta.sub + '</span></div>'
      : "";

    const chapNum = getChapterNumber(extractChapterIdAutomatically(q));
    const chosen = placementModalState.answers[q.id] || "";
    const isFlagged = Boolean(placementModalState.flags[q.id]);
    const cardCls = "placement-diag-question-card" +
      (chosen ? " is-answered" : "") +
      (isFlagged ? " is-flagged" : "");

    const optionsHtml = (q.options || []).map(function (opt) {
      const optCls = "placement-diag-opt-btn" + (chosen === opt.key ? " is-selected" : "");
      return (
        '<button type="button" class="' + optCls + '" data-diag-q-id="' + escapeHtml(q.id) + '" data-diag-q-idx="' + idx + '" data-diag-opt="' + escapeHtml(opt.key) + '">' +
          '<span class="placement-diag-opt-key">' + escapeHtml(opt.key) + '.</span>' +
          '<span>' + escapeHtml(opt.text) + '</span>' +
        '</button>'
      );
    }).join("");

    return (
      dividerHtml +
      '<article class="' + cardCls + '" id="diag-q-card-' + idx + '">' +
        '<div class="placement-diag-q-header">' +
          '<div class="diag-q-header-left">' +
            '<span class="academic-badge">Câu ' + (idx + 1) + ' / ' + questions.length + ' • Chương ' + chapNum + '</span>' +
            (q.topic ? '<span style="font-size:0.75rem;color:var(--text-muted);font-weight:600;">' + escapeHtml(q.topic) + '</span>' : '') +
          '</div>' +
          '<button type="button" class="diag-flag-btn' + (isFlagged ? " is-flagged" : "") + '" data-diag-flag-id="' + escapeHtml(q.id) + '" data-diag-flag-idx="' + idx + '">' +
            (isFlagged ? "🚩 Đã cắm cờ" : "🚩 Xem lại") +
          '</button>' +
        '</div>' +
        '<div class="placement-diag-q-text">' + escapeHtml(q.question) + '</div>' +
        '<div class="placement-diag-options-grid">' + optionsHtml + '</div>' +
      '</article>'
    );
  }).join("");

  renderDiagnosticPalette();
}

function showDiagnosticExamSubView() {
  const examView = document.getElementById("placement-diag-exam-view");
  const reportView = document.getElementById("placement-diag-report-view");
  const topSubmitBtn = document.getElementById("placement-diag-submit-btn");
  const mobileDrawerBtn = document.getElementById("placement-diag-open-drawer-btn");

  if (examView) examView.style.display = "block";
  if (reportView) reportView.style.display = "none";
  if (topSubmitBtn) topSubmitBtn.style.display = "inline-flex";
  if (mobileDrawerBtn) mobileDrawerBtn.style.display = "";
}

function showDiagnosticReportSubView() {
  const examView = document.getElementById("placement-diag-exam-view");
  const reportView = document.getElementById("placement-diag-report-view");
  const topSubmitBtn = document.getElementById("placement-diag-submit-btn");
  const mobileDrawerBtn = document.getElementById("placement-diag-open-drawer-btn");

  if (examView) examView.style.display = "none";
  if (reportView) reportView.style.display = "block";
  if (topSubmitBtn) topSubmitBtn.style.display = "none";
  if (mobileDrawerBtn) mobileDrawerBtn.style.display = "none";
  setDiagnosticDrawerOpen(false);

  const modal = document.getElementById("placement-onboarding-modal");
  if (modal) modal.scrollTop = 0;
}

function buildPlacementDiagnosticQuestions() {
  const picked = buildStratifiedDiagnosticQuestions();
  placementModalState.questions = picked;
  placementModalState.answers = {};
  placementModalState.flags = {};
  placementModalState.activeIdx = 0;
  placementModalState.submitted = false;
  placementModalState.isRunning = true;
  placementModalState.reviewFilter = "all";
  placementModalState.result = null;
  placementModalState.aiReport = null;
  placementModalState.isAiLoading = false;
  placementModalState.startTimeMs = Date.now();
  placementModalState.endTimeMs = placementModalState.startTimeMs + DIAGNOSTIC_DURATION_SEC * 1000;
  placementModalState.remainingSec = DIAGNOSTIC_DURATION_SEC;

  showDiagnosticExamSubView();
  renderDiagnosticQuestions();
  persistDiagnosticDraftToSession();
  startDiagnosticCountdownTicker();

  const modal = document.getElementById("placement-onboarding-modal");
  if (modal) modal.scrollTop = 0;
}

function jumpToDiagnosticQuestion(idx) {
  if (isNaN(idx) || idx < 0 || idx >= placementModalState.questions.length) return;
  placementModalState.activeIdx = idx;
  setDiagnosticDrawerOpen(false);
  renderDiagnosticPalette();
  persistDiagnosticDraftToSession();
  const cardEl = document.getElementById("diag-q-card-" + idx);
  if (cardEl) {
    cardEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function buildFallbackDiagnosticReport(summary) {
  const ch1 = summary.ch1Correct;
  const ch2 = summary.ch2Correct;
  const ch3 = summary.ch3Correct;
  const score10 = summary.score10;

  let rankTitle = "🌱 Người mới khởi hành Triết học";
  if (summary.recommendedLevel === "all") {
    rankTitle = "🎓 Nền tảng Toàn diện 3 Chương";
  } else if (summary.recommendedLevel === "ch2") {
    rankTitle = "📘 Đã vững Nhập môn • Sẵn sàng Phép biện chứng";
  } else if (score10 >= 5.0) {
    rankTitle = "🧭 Nền tảng đang hình thành";
  }

  const levelDesc = summary.recommendedLevel === "all"
    ? "Bạn đạt điều kiện mở khóa toàn bộ 3 Chương và Phòng thi thử 45 phút."
    : (summary.recommendedLevel === "ch2"
        ? "Bạn nắm chắc nền tảng Chương 1 nên được mở sẵn Chương 1 & Chương 2 (Chương 3 khóa mềm)."
        : "Bạn nên củng cố chắc nền tảng Chương 1 trước khi mở khóa tuần tự sang Chương 2 & Chương 3.");

  const overallEvaluation =
    "Bạn hoàn thành bài test chẩn đoán với " + summary.totalCorrect + "/" + summary.totalQuestions +
    " câu đúng (" + score10.toFixed(1) + "/10 điểm): Chương 1 đạt " + ch1 + "/15, Chương 2 đạt " + ch2 +
    "/15 và Chương 3 đạt " + ch3 + "/15. " + levelDesc;

  const topicCorrectMap = {};
  const topicWrongMap = {};
  (summary.items || []).forEach(function (entry) {
    const q = entry.questionObj;
    const topicLabel = "Chương " + getChapterNumber(extractChapterIdAutomatically(q)) + " (" + (q.topic || "Chủ đề trọng tâm") + ")";
    if (entry.isCorrect) {
      topicCorrectMap[topicLabel] = (topicCorrectMap[topicLabel] || 0) + 1;
    } else {
      topicWrongMap[topicLabel] = (topicWrongMap[topicLabel] || 0) + 1;
    }
  });

  const masteredStrengths = Object.keys(topicCorrectMap)
    .sort(function (a, b) { return topicCorrectMap[b] - topicCorrectMap[a]; })
    .slice(0, 4)
    .map(function (t) {
      return "Nắm vững nội dung " + t + " (" + topicCorrectMap[t] + " câu đúng).";
    });
  if (masteredStrengths.length === 0) {
    masteredStrengths.push("Đã tiếp cận đầy đủ cấu trúc 3 chương của học phần Triết học Mác - Lênin (PHI1001).");
  }

  const errorGapsAnalysis = Object.keys(topicWrongMap)
    .sort(function (a, b) { return topicWrongMap[b] - topicWrongMap[a]; })
    .slice(0, 5)
    .map(function (t) {
      return "Cần ôn kỹ lại " + t + " (" + topicWrongMap[t] + " câu sai hoặc bỏ trống).";
    });
  if (errorGapsAnalysis.length === 0) {
    errorGapsAnalysis.push("Chưa ghi nhận lỗ hổng lý thuyết ở ngân hàng 45 câu cơ bản; hãy chuyển sang luyện tự luận 66 câu và Vấn đáp Socratic.");
  }

  const sortedChapters = [
    { num: 1, correct: ch1, title: "Chương 1: Triết học & Vấn đề cơ bản" },
    { num: 2, correct: ch2, title: "Chương 2: Chủ nghĩa duy vật biện chứng" },
    { num: 3, correct: ch3, title: "Chương 3: Chủ nghĩa duy vật lịch sử" }
  ].sort(function (a, b) { return a.correct - b.correct; });

  const actionableRoadmap = [
    "Ưu tiên số 1: Vào mục 2. Không gian học liệu đọc Tóm tắt lý thuyết & Slide của " + sortedChapters[0].title + " (đang đạt " + sortedChapters[0].correct + "/15 câu).",
    "Ưu tiên số 2: Luyện lại toàn bộ câu làm sai trong Phòng luyện tập (mục Câu hay làm sai) và ôn Thẻ ghi nhớ Flashcards 3D cho " + sortedChapters[1].title + ".",
    "Ưu tiên số 3: Thực hành Vấn đáp Socratic hoặc Tự luận 66 câu để vận dụng liên hệ thực tiễn và củng cố " + sortedChapters[2].title + "."
  ];

  return {
    rankTitle: rankTitle,
    overallEvaluation: overallEvaluation,
    masteredStrengths: masteredStrengths,
    errorGapsAnalysis: errorGapsAnalysis,
    actionableRoadmap: actionableRoadmap,
    isFallback: true
  };
}

function renderDiagnosticAiReportBox() {
  const boxEl = document.getElementById("diag-ai-report-container");
  if (!boxEl) return;

  if (placementModalState.isAiLoading) {
    boxEl.innerHTML =
      '<div class="diag-ai-loading-box">' +
        '<span class="diag-ai-report-avatar" aria-hidden="true">' + getCuPhiMascotSvg(36, false) + '</span>' +
        '<span>🦉 Cú Phi đang phân tích chi tiết các câu đúng &amp; câu sai trên 3 chương để lập nhận xét chuyên sâu cho bạn...</span>' +
      '</div>';
    return;
  }

  const report = placementModalState.aiReport;
  if (!report) {
    boxEl.innerHTML = "";
    return;
  }

  let weakestChapNum = 1;
  if (placementModalState.result) {
    weakestChapNum = findWeakestChapterNumberFromScores(
      {
        chuong_1: placementModalState.result.ch1Correct,
        chuong_2: placementModalState.result.ch2Correct,
        chuong_3: placementModalState.result.ch3Correct
      },
      { chuong_1: 15, chuong_2: 15, chuong_3: 15 }
    );
  }

  boxEl.innerHTML = buildCuPhiAssessmentReportHtml(report, {
    weakestChapNum: weakestChapNum,
    ctaAttrName: "data-cuphi-open-priority-chapter",
    headerTitle: "🦉 Nhận xét tổng quan từ Cú Phi",
    roadmapTitle: "🧭 Lộ trình 3 bước Cú Phi đề xuất cho bạn",
    ctaPrefix: "Ưu tiên ôn tập ngay tại Chương " + weakestChapNum + " để bứt phá điểm số nhanh nhất:",
    ctaButtonText: "🚀 Mở ngay Chương " + weakestChapNum + " để ôn trước tiên →"
  });
}

async function openPriorityChapterFromDiagnostic(chapNum) {
  const safeChapNum = Math.min(3, Math.max(1, Number(chapNum) || 1));
  const targetChapId = getChapterIdByNum(safeChapNum);

  await confirmDiagnosticRoadmap();

  if (!isChapterUnlocked(targetChapId)) {
    if (progressionState.bypassedChapters.indexOf(targetChapId) === -1) {
      progressionState.bypassedChapters.push(targetChapId);
    }
    await persistProgressionState();
    refreshProgressionUI();
  }

  const targetLesson = getLessonKeys().find(function (k) {
    return resolveLessonChapterId(k, LESSONS_DATA[k]) === targetChapId;
  }) || getFirstUnlockedIncompleteLesson(targetChapId);

  if (targetLesson) {
    selectLesson(targetLesson);
    switchDashboardView("view-materials");
    showFriendlyBanner(
      "🦉 Cú Phi đã mở Chương " + safeChapNum + " để bạn ôn ngay trọng tâm còn yếu!",
      "success",
      4500
    );
  }
}

function renderDiagnosticReviewList() {
  const container = document.getElementById("diag-review-list");
  if (!container || !placementModalState.result) return;

  const items = placementModalState.result.items || [];
  const totalCount = items.length;
  const wrongCount = items.filter(function (it) { return !it.isCorrect; }).length;
  const correctCount = totalCount - wrongCount;

  const allBtn = document.getElementById("diag-review-btn-all");
  const wrongBtn = document.getElementById("diag-review-btn-wrong");
  const correctBtn = document.getElementById("diag-review-btn-correct");
  if (allBtn) allBtn.textContent = "Tất cả (" + totalCount + ")";
  if (wrongBtn) wrongBtn.textContent = "❌ Chỉ xem câu sai (" + wrongCount + ")";
  if (correctBtn) correctBtn.textContent = "✅ Câu đúng (" + correctCount + ")";

  document.querySelectorAll(".diag-review-filter-btn").forEach(function (btn) {
    const isMatch = btn.getAttribute("data-diag-review-filter") === placementModalState.reviewFilter;
    btn.className = isMatch
      ? "btn btn-primary btn-sm diag-review-filter-btn"
      : "btn btn-secondary btn-sm diag-review-filter-btn";
  });

  const filtered = items.filter(function (it) {
    if (placementModalState.reviewFilter === "wrong") return !it.isCorrect;
    if (placementModalState.reviewFilter === "correct") return it.isCorrect;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML =
      '<div class="quiz-empty-state-card">' +
        (placementModalState.reviewFilter === "wrong"
          ? "🎉 Tuyệt vời! Bạn không làm sai câu nào trong bài Test chẩn đoán!"
          : "Không có câu hỏi nào khớp bộ lọc này.") +
      '</div>';
    return;
  }

  container.innerHTML = filtered.map(function (entry) {
    const q = entry.questionObj;
    const chapNum = getChapterNumber(extractChapterIdAutomatically(q));
    const chosen = entry.chosenAnswer;
    const optsHtml = (q.options || []).map(function (opt) {
      let cls = "placement-diag-opt-btn";
      if (opt.key === q.correctAnswer) {
        cls += " is-correct";
      } else if (chosen && opt.key === chosen) {
        cls += " is-wrong";
      }
      return (
        '<div class="' + cls + '">' +
          '<span class="placement-diag-opt-key">' + escapeHtml(opt.key) + '.</span>' +
          '<span>' + escapeHtml(opt.text) + '</span>' +
        '</div>'
      );
    }).join("");

    const statusBadge = entry.isCorrect
      ? '<span class="academic-badge" style="background:var(--color-success-soft);color:var(--color-success);">✓ Đúng</span>'
      : '<span class="academic-badge" style="background:var(--color-danger-soft);color:var(--color-danger);">' + (chosen ? ("✕ Sai (Chọn " + escapeHtml(chosen) + ")") : "✕ Bỏ trống") + '</span>';

    const optExps = q.optionExplanations && typeof q.optionExplanations === "object" ? q.optionExplanations : {};
    const chosenNote = (!entry.isCorrect && chosen && optExps[chosen])
      ? ("<div><strong>Lý do dễ nhầm (" + escapeHtml(chosen) + "):</strong> " + escapeHtml(optExps[chosen]) + "</div>")
      : "";
    const explanationHtml =
      '<div class="diag-review-explanation">' +
        chosenNote +
        '<div><strong>Đáp án đúng (' + escapeHtml(q.correctAnswer) + '):</strong> ' +
        escapeHtml(q.generalExplanation || optExps[q.correctAnswer] || "") + '</div>' +
      '</div>';

    return (
      '<article class="placement-diag-question-card diag-review-card ' + (entry.isCorrect ? "is-correct" : "is-wrong") + '">' +
        '<div class="placement-diag-q-header">' +
          '<div class="diag-q-header-left">' +
            '<span class="academic-badge">Câu ' + (entry.index + 1) + ' • Chương ' + chapNum + '</span>' +
            (q.topic ? '<span style="font-size:0.75rem;color:var(--text-muted);font-weight:600;">' + escapeHtml(q.topic) + '</span>' : '') +
          '</div>' +
          statusBadge +
        '</div>' +
        '<div class="placement-diag-q-text">' + escapeHtml(q.question) + '</div>' +
        '<div class="placement-diag-options-grid">' + optsHtml + '</div>' +
        explanationHtml +
      '</article>'
    );
  }).join("");
}

function updateDiagnosticHeroRankBadge(rankTitle) {
  updateResultHeroRankBadge("diag-result-hero-card-container", rankTitle);
}

function renderDiagnosticReportHero(summary, options) {
  const opts = options || {};
  const heroEl = document.getElementById("placement-diag-result");
  const badgeEl = document.getElementById("diag-report-recommended-badge");
  const barsEl = document.getElementById("diag-report-chapters-bars");
  const wrongLabelEl = document.getElementById("diag-wrong-count-label");
  const mistakeCheckEl = document.getElementById("diag-add-mistakes-checkbox");

  if (heroEl && summary) {
    heroEl.setAttribute("data-recommended-level", summary.recommendedLevel || "ch1");
  }

  const rankTitle = (placementModalState.aiReport && placementModalState.aiReport.rankTitle) ||
    (summary.recommendedLevel === "all"
      ? "🎓 Nền tảng Toàn diện 3 Chương"
      : (summary.recommendedLevel === "ch2"
          ? "📘 Đã nắm Chương 1 • Sẵn sàng Chương 2"
          : "🌱 Khởi động từ Chương 1"));

  if (opts.skipHeroRerender) {
    updateDiagnosticHeroRankBadge(rankTitle);
  } else {
    renderTestResultHeroCard({
      containerId: "diag-result-hero-card-container",
      correctCount: summary.totalCorrect,
      wrongCount: summary.wrongCount,
      skippedCount: summary.skippedCount,
      totalCount: summary.totalQuestions,
      score10: summary.score10,
      elapsedSec: summary.elapsedSec,
      subtitleBadge: rankTitle,
      onAiAnalyzeClick: function () {
        const aiBox = document.getElementById("diag-ai-report-container");
        if (aiBox) {
          aiBox.scrollIntoView({ behavior: "smooth", block: "start" });
          aiBox.classList.add("is-scroll-focus");
          setTimeout(function () {
            aiBox.classList.remove("is-scroll-focus");
          }, 1600);
        }
      },
      onViewDetailsClick: function () {
        const reviewSec = document.getElementById("diag-review-section");
        if (reviewSec) {
          reviewSec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });
  }

  const levelBadgeMap = {
    all: "🎓 Mở khóa toàn bộ 3 Chương & Thi thử 45 phút",
    ch2: "📘 Mở khóa Chương 1 & Chương 2 (Chương 3 khóa mềm)",
    ch1: "🌱 Xuất phát từ Chương 1 (Chương 2 & 3 khóa mềm)"
  };
  if (badgeEl) badgeEl.textContent = levelBadgeMap[summary.recommendedLevel] || levelBadgeMap.ch1;

  if (barsEl) {
    const chapCards = [
      { label: "Chương 1 • Nhập môn", correct: summary.ch1Correct, total: 15 },
      { label: "Chương 2 • Duy vật biện chứng", correct: summary.ch2Correct, total: 15 },
      { label: "Chương 3 • Duy vật lịch sử", correct: summary.ch3Correct, total: 15 }
    ];
    barsEl.innerHTML = chapCards.map(function (c) {
      const pct = Math.round((c.correct / c.total) * 100);
      const fillCls = "diag-chap-bar-fill" + (pct >= 67 ? "" : (pct >= 45 ? " is-mid" : " is-low"));
      return (
        '<div class="diag-chap-bar-card">' +
          '<div class="diag-chap-bar-head">' +
            '<span>' + c.label + '</span>' +
            '<span>' + c.correct + '/' + c.total + ' (' + pct + '%)</span>' +
          '</div>' +
          '<div class="diag-chap-bar-track"><div class="' + fillCls + '" style="width:' + pct + '%;"></div></div>' +
        '</div>'
      );
    }).join("");
  }

  if (wrongLabelEl) wrongLabelEl.textContent = String(summary.wrongQuestionIds.length);
  if (mistakeCheckEl) {
    mistakeCheckEl.checked = summary.wrongQuestionIds.length > 0;
    mistakeCheckEl.disabled = summary.wrongQuestionIds.length === 0;
  }
}

async function fetchDiagnosticAiAnalysis(summary) {
  placementModalState.isAiLoading = true;
  renderDiagnosticAiReportBox();

  try {
    const res = await callServerlessAiEndpoint({
      mode: "diagnostic_report",
      totalQuestions: summary.totalQuestions,
      totalCorrect: summary.totalCorrect,
      score10: summary.score10,
      recommendedLevel: summary.recommendedLevel,
      studentMajor: activeStudentMajor,
      chapterScores: {
        chuong_1: summary.ch1Correct,
        chuong_2: summary.ch2Correct,
        chuong_3: summary.ch3Correct
      },
      correctQuestionIds: summary.correctQuestionIds,
      wrongItems: summary.wrongItems
    });

    if (res && res.report && res.report.rankTitle) {
      placementModalState.aiReport = Object.assign({ isFallback: false }, res.report);
    } else {
      placementModalState.aiReport = buildFallbackDiagnosticReport(summary);
    }
  } catch (err) {
    console.warn("[Diagnostic AI Report] Chuyển sang phân tích dự phòng:", err && err.message ? err.message : err);
    placementModalState.aiReport = buildFallbackDiagnosticReport(summary);
  } finally {
    placementModalState.isAiLoading = false;
    renderDiagnosticReportHero(summary, { skipHeroRerender: true });
    renderDiagnosticAiReportBox();
  }
}

async function submitPlacementDiagnostic(isAutoTimeout) {
  if (placementModalState.submitted) return;
  const questions = placementModalState.questions || [];
  if (questions.length === 0) return;

  const answeredCount = questions.filter(function (q) {
    return Boolean(placementModalState.answers[q.id]);
  }).length;
  const unansweredCount = questions.length - answeredCount;

  if (!isAutoTimeout && unansweredCount > 0) {
    const confirmSubmit = window.confirm(
      "Bạn mới làm " + answeredCount + "/" + questions.length + " câu (còn " + unansweredCount +
      " câu chưa chọn). Bạn có chắc chắn muốn nộp bài để chấm điểm & đánh giá trình độ ngay bây giờ?"
    );
    if (!confirmSubmit) return;
  }

  stopDiagnosticTimer();
  placementModalState.isRunning = false;
  placementModalState.submitted = true;
  clearDiagnosticDraftSession();

  const elapsedSec = Math.max(
    1,
    Math.min(DIAGNOSTIC_DURATION_SEC, Math.round((Date.now() - (placementModalState.startTimeMs || Date.now())) / 1000))
  );

  let ch1Correct = 0;
  let ch2Correct = 0;
  let ch3Correct = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const correctQuestionIds = [];
  const wrongQuestionIds = [];
  const wrongItems = [];
  const items = [];

  questions.forEach(function (q, idx) {
    const chosen = placementModalState.answers[q.id] || "";
    const isCorrect = Boolean(chosen && chosen === q.correctAnswer);
    const chapNum = getChapterNumber(extractChapterIdAutomatically(q));
    if (isCorrect) {
      if (chapNum === 1) ch1Correct += 1;
      else if (chapNum === 2) ch2Correct += 1;
      else ch3Correct += 1;
      correctQuestionIds.push(q.id);
    } else {
      if (chosen) {
        wrongCount += 1;
      } else {
        skippedCount += 1;
      }
      wrongQuestionIds.push(q.id);
      wrongItems.push({ id: q.id, chosenAnswer: chosen });
    }
    items.push({
      index: idx,
      questionObj: q,
      chosenAnswer: chosen,
      isCorrect: isCorrect
    });
  });

  const totalCorrect = ch1Correct + ch2Correct + ch3Correct;
  const totalQuestions = questions.length;
  const score10 = Math.round((totalCorrect / totalQuestions) * 100) / 10;
  playStudySfx(score10 >= 5.0 ? "correct" : "wrong");

  let recommendedLevel = "ch1";
  if (totalCorrect >= 36 && ch1Correct >= 10 && ch2Correct >= 10 && ch3Correct >= 10) {
    recommendedLevel = "all";
  } else if (ch1Correct >= 10) {
    recommendedLevel = "ch2";
  }

  const summary = {
    totalQuestions: totalQuestions,
    totalCorrect: totalCorrect,
    wrongCount: wrongCount,
    skippedCount: skippedCount,
    score10: score10,
    ch1Correct: ch1Correct,
    ch2Correct: ch2Correct,
    ch3Correct: ch3Correct,
    recommendedLevel: recommendedLevel,
    elapsedSec: elapsedSec,
    correctQuestionIds: correctQuestionIds,
    wrongQuestionIds: wrongQuestionIds,
    wrongItems: wrongItems,
    items: items
  };

  placementModalState.result = summary;
  placementModalState.aiReport = null;
  placementModalState.reviewFilter = "all";

  showDiagnosticReportSubView();
  renderDiagnosticReportHero(summary);
  renderDiagnosticReviewList();
  await fetchDiagnosticAiAnalysis(summary);
}

async function confirmDiagnosticRoadmap() {
  const result = placementModalState.result;
  if (!result) return;

  const addMistakesCheckbox = document.getElementById("diag-add-mistakes-checkbox");
  if (addMistakesCheckbox && addMistakesCheckbox.checked && result.wrongQuestionIds.length > 0) {
    await recordMistakeQuestionIds(result.wrongQuestionIds);
  }

  const report = placementModalState.aiReport || buildFallbackDiagnosticReport(result);
  const diagnosticPayload = {
    score10: result.score10,
    totalCorrect: result.totalCorrect,
    totalQuestions: result.totalQuestions,
    ch1Correct: result.ch1Correct,
    ch2Correct: result.ch2Correct,
    ch3Correct: result.ch3Correct,
    recommendedLevel: result.recommendedLevel,
    elapsedSec: result.elapsedSec,
    rankTitle: report.rankTitle || "",
    overallEvaluation: report.overallEvaluation || "",
    masteredStrengths: report.masteredStrengths || [],
    errorGapsAnalysis: report.errorGapsAnalysis || [],
    actionableRoadmap: report.actionableRoadmap || [],
    completedAt: new Date().toISOString()
  };

  await applyPlacementSelection(result.recommendedLevel, {
    keepModalOpen: false,
    source: "diagnostic",
    diagnosticResult: diagnosticPayload
  });
  await recordStudyActivityForStreak("quiz", result.totalQuestions);
}

function switchPlacementModalMode(mode) {
  const nextMode = mode === "diagnostic" ? "diagnostic" : "quick";
  if (nextMode === "quick" && placementModalState.mode === "diagnostic" && placementModalState.isRunning && !placementModalState.submitted) {
    const answeredCount = placementModalState.questions.filter(function (q) {
      return Boolean(placementModalState.answers[q.id]);
    }).length;
    if (answeredCount > 0) {
      const ok = window.confirm("Bạn đang làm dở " + answeredCount + " câu trong bài Test chẩn đoán. Quay lại Chế độ A sẽ tạm dừng đồng hồ?");
      if (!ok) return;
    }
    stopDiagnosticTimer();
  }

  placementModalState.mode = nextMode;

  const modal = document.getElementById("placement-onboarding-modal");
  const backdrop = document.getElementById("placement-onboarding-backdrop");
  const quickTab = document.getElementById("placement-mode-tab-quick");
  const diagTab = document.getElementById("placement-mode-tab-diagnostic");
  const quickPanel = document.getElementById("placement-panel-quick");
  const diagPanel = document.getElementById("placement-panel-diagnostic");

  const isFullpage = nextMode === "diagnostic";
  if (modal) modal.classList.toggle("is-fullpage-workspace", isFullpage);
  if (backdrop) backdrop.classList.toggle("is-hidden-for-fullpage", isFullpage);

  if (quickTab) {
    quickTab.classList.toggle("is-active", !isFullpage);
    quickTab.setAttribute("aria-selected", !isFullpage ? "true" : "false");
  }
  if (diagTab) {
    diagTab.classList.toggle("is-active", isFullpage);
    diagTab.setAttribute("aria-selected", isFullpage ? "true" : "false");
  }
  if (quickPanel) quickPanel.classList.toggle("is-active", !isFullpage);
  if (diagPanel) diagPanel.classList.toggle("is-active", isFullpage);

  if (isFullpage) {
    if (placementModalState.submitted && placementModalState.result) {
      showDiagnosticReportSubView();
      renderDiagnosticReportHero(placementModalState.result);
      renderDiagnosticAiReportBox();
      renderDiagnosticReviewList();
    } else if (placementModalState.isRunning && placementModalState.questions.length > 0) {
      const remainSec = Math.max(0, Math.ceil((placementModalState.endTimeMs - Date.now()) / 1000));
      placementModalState.remainingSec = remainSec;
      showDiagnosticExamSubView();
      renderDiagnosticQuestions();
      startDiagnosticCountdownTicker();
    } else {
      buildPlacementDiagnosticQuestions();
    }
  }
}

async function applyPlacementSelection(level, options) {
  const opts = options || {};
  const safeLevel = (level === "ch2" || level === "all") ? level : "ch1";
  const maxChap = safeLevel === "all" ? 3 : (safeLevel === "ch2" ? 2 : 1);

  if (opts.source === "quick") {
    stopDiagnosticTimer();
    placementModalState.isRunning = false;
    clearDiagnosticDraftSession();
  }

  const nextDiagResult = Object.prototype.hasOwnProperty.call(opts, "diagnosticResult")
    ? opts.diagnosticResult
    : progressionState.diagnosticResult;

  progressionState = normalizeProgressionState({
    initialized: true,
    startingLevel: safeLevel,
    unlockedMaxChapter: maxChap,
    bypassedChapters: [],
    updatedAt: new Date().toISOString(),
    diagnosticResult: nextDiagResult
  });

  await persistProgressionState();

  const keys = getLessonKeys();
  if (keys.length > 0) {
    if (currentLessonId && !isLessonUnlocked(currentLessonId)) {
      currentLessonId = getFirstUnlockedIncompleteLesson("chuong_1");
      selectLesson(currentLessonId, { skipSaveReading: true });
    } else if (!opts.silentToast && safeLevel === "ch2" && completedLessons.size === 0) {
      const ch2First = keys.find(function (k) {
        return resolveLessonChapterId(k, LESSONS_DATA[k]) === "chuong_2";
      });
      if (ch2First) {
        currentLessonId = ch2First;
        selectLesson(ch2First, { skipSaveReading: true });
      }
    }
  }

  refreshProgressionUI();

  if (currentActiveViewId === "view-overview") {
    triggerOverviewRoadmapAnimation();
  }

  if (!opts.keepModalOpen) {
    closePlacementOnboardingModal({ skipDefaultInit: true });
  }

  if (!opts.silentToast && !opts.keepModalOpen) {
    const labelMap = {
      ch1: "🌱 Đã thiết lập xuất phát điểm từ Chương 1 (Chương 2 & 3 khóa mềm tuần tự).",
      ch2: "📘 Đã mở khóa Chương 1 & Chương 2 (Chương 3 ở trạng thái khóa mềm).",
      all: "🎓 Đã mở khóa toàn bộ cả 3 Chương và Phòng thi thử 45 phút!"
    };
    showFriendlyBanner(labelMap[safeLevel], "success", 4500);
  }
}

function openPlacementOnboardingModal(options) {
  const opts = options || {};
  placementModalState.isOpen = true;
  placementModalState.isFirstTime = Boolean(opts.isFirstTime);

  refreshProgressionUI();

  const backdrop = document.getElementById("placement-onboarding-backdrop");
  const modal = document.getElementById("placement-onboarding-modal");
  if (backdrop) {
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
  }
  if (modal) {
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
  }

  switchPlacementModalMode(opts.initialMode === "diagnostic" ? "diagnostic" : "quick");
}

function closePlacementOnboardingModal(options) {
  const opts = options || {};
  stopDiagnosticTimer();
  setDiagnosticDrawerOpen(false);
  placementModalState.isOpen = false;
  const backdrop = document.getElementById("placement-onboarding-backdrop");
  const modal = document.getElementById("placement-onboarding-modal");
  if (backdrop) {
    backdrop.classList.remove("is-open", "is-hidden-for-fullpage");
    backdrop.setAttribute("aria-hidden", "true");
  }
  if (modal) {
    modal.classList.remove("is-open", "is-fullpage-workspace");
    modal.setAttribute("aria-hidden", "true");
  }

  if (placementModalState.isFirstTime && !progressionState.initialized && !opts.skipDefaultInit) {
    applyPlacementSelection("ch1", { keepModalOpen: true, silentToast: true });
  }
}

/* ============================================================================
   CỤM TIỆN ÍCH HỖ TRỢ & THÔNG BÁO (CHÂN SIDEBAR TRÁI) + MỤC 7: BÁO LỖI / GÓP Ý,
   NHẮC HỌC TRÊN TRÌNH DUYỆT, ĐIỀU KHOẢN & QUYỀN RIÊNG TƯ, XÓA TÀI KHOẢN
   Cấu hình liên hệ & danh sách thông báo nằm ở ĐẦU file (SUPPORT_*, APP_NOTIFICATIONS).
   ============================================================================ */
const FEEDBACK_ALLOWED_TYPES = ["Sai đáp án câu hỏi", "Lỗi hiển thị", "Góp ý tính năng"];
const FEEDBACK_MIN_LEN = 10;
const FEEDBACK_MAX_LEN = 1000;
const FEEDBACK_SAVE_TIMEOUT_MS = 10000;
const FEEDBACK_MAILTO_BODY_MAX_LEN = 700;
const DELETE_ACCOUNT_CONFIRM_WORD = "XOA";

let supportToastTimerId = null;

/**
 * Toast nổi cố định ở GIỮA-TRÊN màn hình (không dùng góc dưới phải — dành cho linh vật Cú Phi).
 * Dùng thay #firebase-toast-banner vì banner đó nằm đầu vùng cuộn nên không thấy được khi đang ở cuối trang Cài đặt.
 */
function showSupportToast(message, type, durationMs) {
  let toastEl = document.getElementById("support-toast");
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.id = "support-toast";
    toastEl.className = "support-toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    document.body.appendChild(toastEl);
  }
  const safeType = (type === "success" || type === "warning") ? type : "info";
  toastEl.textContent = String(message || "");
  toastEl.className = "support-toast is-shown toast-" + safeType;
  if (supportToastTimerId !== null) {
    clearTimeout(supportToastTimerId);
    supportToastTimerId = null;
  }
  const ms = typeof durationMs === "number" && durationMs > 0 ? durationMs : 5000;
  supportToastTimerId = setTimeout(function () {
    toastEl.classList.remove("is-shown");
    supportToastTimerId = null;
  }, ms);
}
let activeSupportModalEl = null;
let supportModalReturnFocusEl = null;
let isFeedbackSubmitting = false;
let isAccountDeleteInFlight = false;

function buildSupportMailtoUrl(subject, body) {
  let url = "mailto:" + SUPPORT_EMAIL + "?subject=" + encodeURIComponent(subject || SUPPORT_MAIL_SUBJECT);
  if (body) {
    url += "&body=" + encodeURIComponent(body);
  }
  return url;
}

function applySupportLinks() {
  document.querySelectorAll("[data-support-link]").forEach(function (el) {
    const kind = el.getAttribute("data-support-link");
    if (kind === "zalo") {
      el.setAttribute("href", SUPPORT_ZALO_URL);
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    } else if (kind === "mail") {
      el.setAttribute("href", buildSupportMailtoUrl());
    }
  });
}

/* ---------- Chuông thông báo cập nhật ---------- */
function readReadNotificationIds() {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_READ_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter(function (x) { return typeof x === "string"; }) : []);
  } catch (err) {
    console.warn("[Notifications] Không đọc được triethoc_read_notifs:", err);
    return new Set();
  }
}

function writeReadNotificationIds(idSet) {
  try {
    localStorage.setItem(NOTIFICATIONS_READ_STORAGE_KEY, JSON.stringify(Array.from(idSet)));
  } catch (err) {
    console.warn("[Notifications] Không lưu được triethoc_read_notifs:", err);
  }
}

function formatNotificationDate(isoDate) {
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + "/" + m[2] + "/" + m[1] : String(isoDate || "");
}

function renderNotificationCenter() {
  const badgeEl = document.getElementById("sidebar-notif-badge");
  const listEl = document.getElementById("sidebar-notif-list");
  const countEl = document.getElementById("sidebar-notif-panel-count");
  const markAllBtn = document.getElementById("sidebar-notif-markall-btn");
  const bellBtn = document.getElementById("sidebar-notif-btn");
  if (!listEl) return;

  const readIds = readReadNotificationIds();
  const unreadCount = APP_NOTIFICATIONS.filter(function (n) { return !readIds.has(n.id); }).length;

  if (badgeEl) {
    badgeEl.hidden = unreadCount === 0;
    badgeEl.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
  }
  if (bellBtn) {
    const label = unreadCount > 0
      ? "Thông báo cập nhật (" + unreadCount + " chưa đọc)"
      : "Thông báo cập nhật (đã đọc hết)";
    bellBtn.setAttribute("aria-label", label);
  }
  if (countEl) {
    countEl.textContent = unreadCount > 0 ? unreadCount + " chưa đọc" : "Đã đọc hết";
  }
  if (markAllBtn) {
    markAllBtn.disabled = unreadCount === 0;
  }

  listEl.innerHTML = APP_NOTIFICATIONS.map(function (n) {
    const isUnread = !readIds.has(n.id);
    return '<li class="sidebar-notif-item' + (isUnread ? " is-unread" : "") + '" data-notif-id="' + escapeHtml(n.id) + '"' +
      ' tabindex="0" role="button" aria-label="' + escapeHtml(n.title + (isUnread ? " (chưa đọc)" : "")) + '">' +
      '<span class="sidebar-notif-dot" aria-hidden="true"></span>' +
      '<div class="sidebar-notif-item-body">' +
      '<div class="sidebar-notif-item-top">' +
      '<span class="sidebar-notif-tag">' + escapeHtml(n.tag) + "</span>" +
      '<time class="sidebar-notif-date" datetime="' + escapeHtml(n.date) + '">' + escapeHtml(formatNotificationDate(n.date)) + "</time>" +
      "</div>" +
      '<strong class="sidebar-notif-title">' + escapeHtml(n.title) + "</strong>" +
      '<p class="sidebar-notif-content">' + escapeHtml(n.content) + "</p>" +
      "</div></li>";
  }).join("");
}

function markNotificationRead(notifId) {
  const readIds = readReadNotificationIds();
  if (readIds.has(notifId)) return;
  readIds.add(notifId);
  writeReadNotificationIds(readIds);
  renderNotificationCenter();
}

function markAllNotificationsRead() {
  const readIds = readReadNotificationIds();
  APP_NOTIFICATIONS.forEach(function (n) { readIds.add(n.id); });
  writeReadNotificationIds(readIds);
  renderNotificationCenter();
}

function setNotificationPanelOpen(isOpen, options) {
  const panelEl = document.getElementById("sidebar-notif-panel");
  const bellBtn = document.getElementById("sidebar-notif-btn");
  if (!panelEl || !bellBtn) return;
  const openFlag = Boolean(isOpen);
  panelEl.hidden = !openFlag;
  bellBtn.setAttribute("aria-expanded", openFlag ? "true" : "false");
  if (openFlag) {
    renderNotificationCenter();
  } else if (options && options.restoreFocus) {
    bellBtn.focus();
  }
}

/* ---------- Thông báo nhắc học trên trình duyệt (Notification API) ---------- */
function getBrowserNotificationState() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission; // "granted" | "denied" | "default"
}

function syncBrowserNotifUI() {
  const statusEl = document.getElementById("settings-notif-status");
  const btnEl = document.getElementById("settings-notif-btn");
  const state = getBrowserNotificationState();
  if (statusEl) {
    statusEl.classList.remove("is-on", "is-off", "is-default");
    if (state === "granted") {
      statusEl.textContent = "Đã bật";
      statusEl.classList.add("is-on");
    } else if (state === "denied") {
      statusEl.textContent = "Đã chặn";
      statusEl.classList.add("is-off");
    } else if (state === "unsupported") {
      statusEl.textContent = "Không hỗ trợ";
      statusEl.classList.add("is-off");
    } else {
      statusEl.textContent = "Chưa bật";
      statusEl.classList.add("is-default");
    }
  }
  if (btnEl) {
    btnEl.disabled = state === "unsupported";
    if (!btnEl.classList.contains("settings-row-btn")) {
      btnEl.textContent = state === "granted" ? "✓ Đã bật" : (state === "denied" ? "🔕 Cách bật lại" : "🔔 Bật thông báo");
    }
  }
}

async function handleBrowserNotifButtonClick() {
  const state = getBrowserNotificationState();
  if (state === "unsupported") {
    showSupportToast("Trình duyệt này không hỗ trợ thông báo (Notification API).", "warning", 4500);
    return;
  }
  if (state === "granted") {
    showSupportToast("🔔 Thông báo nhắc học đang bật. Để tắt: bấm biểu tượng ổ khóa cạnh địa chỉ web → Thông báo → Chặn.", "info", 6500);
    return;
  }
  if (state === "denied") {
    showSupportToast("🔕 Thông báo đang bị chặn. Hãy mở biểu tượng ổ khóa cạnh địa chỉ web → Thông báo → Cho phép, rồi tải lại trang.", "warning", 7000);
    return;
  }

  let result = "default";
  try {
    result = await Notification.requestPermission();
  } catch (err) {
    console.error("[Notifications] Không thể xin quyền thông báo:", err);
  }
  syncBrowserNotifUI();

  if (result === "granted") {
    showSupportToast("🔔 Đã bật thông báo nhắc học trên trình duyệt.", "success", 4000);
    try {
      new Notification("Cú Phi nhắc học 📚", {
        body: "Thông báo đã bật! Mỗi ngày dành vài phút ôn Triết học để giữ chuỗi tự học nhé."
      });
    } catch (err) {
      console.warn("[Notifications] Không hiển thị được thông báo thử:", err);
    }
  } else if (result === "denied") {
    showSupportToast("Bạn đã từ chối quyền thông báo. Có thể bật lại trong cài đặt trang web của trình duyệt.", "warning", 5500);
  } else {
    showSupportToast("Chưa cấp quyền thông báo (hộp thoại đã bị đóng).", "info", 3500);
  }
}

/* ---------- Hộp thoại dùng chung ---------- */
function getSupportModalFocusables(modalEl) {
  return Array.from(modalEl.querySelectorAll("button, input, select, textarea, a[href]")).filter(function (el) {
    return !el.disabled && el.offsetParent !== null;
  });
}

function openSupportModal(modalId, focusTargetId) {
  const modalEl = document.getElementById(modalId);
  if (!modalEl) return;
  if (activeSupportModalEl && activeSupportModalEl !== modalEl) {
    closeSupportModal(true);
  }
  setNotificationPanelOpen(false);
  supportModalReturnFocusEl = document.activeElement;
  modalEl.classList.add("is-open");
  modalEl.setAttribute("aria-hidden", "false");
  activeSupportModalEl = modalEl;

  const focusEl = (focusTargetId && document.getElementById(focusTargetId)) || getSupportModalFocusables(modalEl)[0];
  if (focusEl) {
    setTimeout(function () { focusEl.focus(); }, 30);
  }
}

function closeSupportModal(skipFocusRestore) {
  if (!activeSupportModalEl) return;
  if (activeSupportModalEl.id === "delete-account-modal" && isAccountDeleteInFlight) return;
  activeSupportModalEl.classList.remove("is-open");
  activeSupportModalEl.setAttribute("aria-hidden", "true");
  activeSupportModalEl = null;
  if (!skipFocusRestore && supportModalReturnFocusEl && typeof supportModalReturnFocusEl.focus === "function") {
    supportModalReturnFocusEl.focus();
  }
  supportModalReturnFocusEl = null;
}

/* ---------- Báo lỗi / Góp ý (Firestore: feedback) ---------- */
function updateFeedbackCounter() {
  const textareaEl = document.getElementById("feedback-content");
  const counterEl = document.getElementById("feedback-counter");
  if (textareaEl && counterEl) {
    counterEl.textContent = textareaEl.value.length + " / " + FEEDBACK_MAX_LEN;
  }
}

function setFeedbackError(message) {
  const errEl = document.getElementById("feedback-error");
  if (errEl) errEl.textContent = message || "";
}

function openFeedbackMailFallback(type, content, reasonText) {
  const trimmedForMail = content.length > FEEDBACK_MAILTO_BODY_MAX_LEN
    ? content.slice(0, FEEDBACK_MAILTO_BODY_MAX_LEN) + "… (nội dung dài, đã rút gọn)"
    : content;
  const body = "Loại phản hồi: " + type + "\n\n" + trimmedForMail +
    "\n\n---\nTài khoản: " + ((activeStudentUser && activeStudentUser.email) || "(chưa rõ)") +
    "\nTrang: " + window.location.pathname + window.location.hash;

  let clipboardNote = "";
  if (content.length > FEEDBACK_MAILTO_BODY_MAX_LEN && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText("Loại phản hồi: " + type + "\n\n" + content).then(function () {
      showSupportToast("Nội dung đầy đủ đã được sao chép vào clipboard — hãy dán vào thư nếu bị cắt.", "info", 6000);
    }).catch(function () { /* bỏ qua */ });
    clipboardNote = " Nội dung dài nên đã sao chép bản đầy đủ vào clipboard.";
  }

  window.location.href = buildSupportMailtoUrl("[PHI1001] " + type, body);
  showSupportToast(reasonText + " Đang mở ứng dụng email để gửi thay thế." + clipboardNote, "warning", 7000);
}

async function handleFeedbackSubmit(event) {
  event.preventDefault();
  if (isFeedbackSubmitting) return;

  const typeEl = document.getElementById("feedback-type");
  const textareaEl = document.getElementById("feedback-content");
  const submitBtn = document.getElementById("feedback-submit-btn");
  if (!typeEl || !textareaEl) return;

  const type = FEEDBACK_ALLOWED_TYPES.indexOf(typeEl.value) !== -1 ? typeEl.value : FEEDBACK_ALLOWED_TYPES[0];
  const content = textareaEl.value.trim();

  if (content.length < FEEDBACK_MIN_LEN) {
    setFeedbackError("Nội dung cần tối thiểu " + FEEDBACK_MIN_LEN + " ký tự (hiện có " + content.length + ").");
    textareaEl.focus();
    return;
  }
  if (content.length > FEEDBACK_MAX_LEN) {
    setFeedbackError("Nội dung tối đa " + FEEDBACK_MAX_LEN + " ký tự.");
    textareaEl.focus();
    return;
  }
  setFeedbackError("");

  const finishUi = function () {
    isFeedbackSubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Gửi phản hồi";
    }
  };

  isFeedbackSubmitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang gửi...";
  }

  if (!activeStudentUser || !db) {
    finishUi();
    closeSupportModal(true);
    openFeedbackMailFallback(type, content, "Chưa kết nối được tài khoản/Firestore.");
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    finishUi();
    closeSupportModal(true);
    openFeedbackMailFallback(type, content, "Bạn đang offline.");
    return;
  }

  try {
    const payload = {
      uid: activeStudentUser.uid,
      email: activeStudentUser.email || "",
      type: type,
      content: content,
      page: (window.location.pathname + window.location.hash).slice(0, 300),
      createdAt: serverTimestamp()
    };
    // addDoc có thể treo vô hạn khi mất mạng (ghi vào hàng đợi) → giới hạn thời gian chờ rồi dùng mailto: dự phòng
    await Promise.race([
      addDoc(collection(db, "feedback"), payload),
      new Promise(function (_, reject) {
        setTimeout(function () {
          const timeoutErr = new Error("Hết thời gian chờ máy chủ.");
          timeoutErr.code = "timeout";
          reject(timeoutErr);
        }, FEEDBACK_SAVE_TIMEOUT_MS);
      })
    ]);
    textareaEl.value = "";
    updateFeedbackCounter();
    finishUi();
    closeSupportModal();
    showSupportToast("✓ Đã gửi phản hồi. Cảm ơn bạn đã giúp hoàn thiện website!", "success", 4500);
  } catch (err) {
    console.error("[Feedback Error] Không lưu được góp ý lên Firestore:", err);
    finishUi();
    closeSupportModal(true);
    const code = err && err.code ? String(err.code) : "";
    const reason = code === "permission-denied"
      ? "Không đủ quyền ghi góp ý lên máy chủ."
      : "Không gửi được góp ý lên máy chủ.";
    openFeedbackMailFallback(type, content, reason);
  }
}

/* ---------- Xóa tài khoản (xác nhận 2 lớp: cảnh báo + gõ XOA) ---------- */
function syncDeleteConfirmButtonState() {
  const inputEl = document.getElementById("delete-confirm-input");
  const confirmBtn = document.getElementById("delete-confirm-btn");
  if (!inputEl || !confirmBtn) return;
  confirmBtn.disabled = isAccountDeleteInFlight || inputEl.value.trim() !== DELETE_ACCOUNT_CONFIRM_WORD;
}

function openDeleteAccountModal() {
  const inputEl = document.getElementById("delete-confirm-input");
  const statusEl = document.getElementById("delete-account-status");
  if (inputEl) {
    inputEl.value = "";
    inputEl.disabled = false;
  }
  if (statusEl) statusEl.textContent = "";
  syncDeleteConfirmButtonState();
  openSupportModal("delete-account-modal", "delete-confirm-input");
}

async function handleDeleteAccountConfirm() {
  const inputEl = document.getElementById("delete-confirm-input");
  const confirmBtn = document.getElementById("delete-confirm-btn");
  const cancelBtn = document.getElementById("delete-cancel-btn");
  const statusEl = document.getElementById("delete-account-status");
  if (!inputEl || !confirmBtn || isAccountDeleteInFlight) return;
  if (inputEl.value.trim() !== DELETE_ACCOUNT_CONFIRM_WORD) {
    syncDeleteConfirmButtonState();
    return;
  }

  isAccountDeleteInFlight = true;
  inputEl.disabled = true;
  if (cancelBtn) cancelBtn.disabled = true;
  confirmBtn.disabled = true;
  confirmBtn.textContent = "Đang xóa...";
  if (statusEl) statusEl.textContent = "Đang xóa dữ liệu — vui lòng không đóng trang. Có thể cần xác thực lại bằng Google.";

  let result = null;
  try {
    result = await deleteStudentAccount();
  } catch (err) {
    console.error("[Account Delete] Lỗi không mong đợi:", err);
    result = { ok: false, message: "Đã xảy ra lỗi không mong đợi khi xóa tài khoản." };
  }

  if (result && result.ok) {
    return; // auth.js đã dọn Web Storage và đang chuyển về trang đăng nhập
  }

  isAccountDeleteInFlight = false;
  inputEl.disabled = false;
  if (cancelBtn) cancelBtn.disabled = false;
  confirmBtn.textContent = "🗑️ Xóa vĩnh viễn";
  syncDeleteConfirmButtonState();
  const failMsg = (result && result.message) || "Không thể xóa tài khoản.";
  if (statusEl) statusEl.textContent = failMsg;
  showSupportToast(failMsg, "warning", 8000);
}

/* ---------- Khởi tạo & gắn sự kiện ---------- */
function initSupportAndAccountFeatures() {
  applySupportLinks();
  renderNotificationCenter();
  syncBrowserNotifUI();

  const bellBtn = document.getElementById("sidebar-notif-btn");
  const panelEl = document.getElementById("sidebar-notif-panel");
  const listEl = document.getElementById("sidebar-notif-list");
  const markAllBtn = document.getElementById("sidebar-notif-markall-btn");

  if (bellBtn && panelEl) {
    bellBtn.addEventListener("click", function () {
      setNotificationPanelOpen(panelEl.hidden);
    });
  }
  if (markAllBtn) {
    markAllBtn.addEventListener("click", markAllNotificationsRead);
  }
  if (listEl) {
    const activateItem = function (target) {
      const itemEl = target && target.closest ? target.closest("[data-notif-id]") : null;
      if (itemEl) markNotificationRead(itemEl.getAttribute("data-notif-id"));
    };
    listEl.addEventListener("click", function (e) { activateItem(e.target); });
    listEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activateItem(e.target);
      }
    });
  }
  document.addEventListener("click", function (e) {
    if (!panelEl || panelEl.hidden) return;
    const barEl = document.getElementById("sidebar-utility-bar");
    if (barEl && !barEl.contains(e.target)) {
      setNotificationPanelOpen(false);
    }
  });
  window.addEventListener("storage", function (e) {
    if (e.key === NOTIFICATIONS_READ_STORAGE_KEY) renderNotificationCenter();
  });

  const settingsFeedbackBtn = document.getElementById("settings-feedback-btn");
  if (settingsFeedbackBtn) {
    settingsFeedbackBtn.addEventListener("click", function () {
      setFeedbackError("");
      updateFeedbackCounter();
      openSupportModal("feedback-modal", "feedback-content");
    });
  }
  const settingsTermsBtn = document.getElementById("settings-terms-btn");
  if (settingsTermsBtn) {
    settingsTermsBtn.addEventListener("click", function () { openSupportModal("terms-modal"); });
  }
  const settingsNotifBtn = document.getElementById("settings-notif-btn");
  if (settingsNotifBtn) {
    settingsNotifBtn.addEventListener("click", handleBrowserNotifButtonClick);
  }
  const settingsDeleteBtn = document.getElementById("settings-delete-account-btn");
  if (settingsDeleteBtn) {
    settingsDeleteBtn.addEventListener("click", openDeleteAccountModal);
  }

  document.querySelectorAll(".support-modal-overlay").forEach(function (overlayEl) {
    overlayEl.addEventListener("mousedown", function (e) {
      if (e.target === overlayEl) closeSupportModal();
    });
    overlayEl.querySelectorAll("[data-support-modal-close]").forEach(function (closeEl) {
      closeEl.addEventListener("click", function () { closeSupportModal(); });
    });
  });

  const feedbackForm = document.getElementById("feedback-form");
  if (feedbackForm) {
    feedbackForm.addEventListener("submit", handleFeedbackSubmit);
  }
  const feedbackTextarea = document.getElementById("feedback-content");
  if (feedbackTextarea) {
    feedbackTextarea.addEventListener("input", function () {
      updateFeedbackCounter();
      setFeedbackError("");
    });
  }

  const deleteInput = document.getElementById("delete-confirm-input");
  if (deleteInput) {
    deleteInput.addEventListener("input", syncDeleteConfirmButtonState);
  }
  const deleteConfirmBtn = document.getElementById("delete-confirm-btn");
  if (deleteConfirmBtn) {
    deleteConfirmBtn.addEventListener("click", handleDeleteAccountConfirm);
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (activeSupportModalEl) {
        closeSupportModal();
        return;
      }
      if (panelEl && !panelEl.hidden) {
        setNotificationPanelOpen(false, { restoreFocus: true });
      }
      return;
    }
    if (e.key === "Tab" && activeSupportModalEl) {
      const focusables = getSupportModalFocusables(activeSupportModalEl);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
}

function bindUIEventListeners() {
  // 1. Điều hướng 5 Tab trên Sidebar & Liên kết Logo về Tổng quan
  document.querySelectorAll(".sidebar-nav-item").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const targetView = btn.getAttribute("data-target-view");
      if (targetView) switchDashboardView(targetView);
    });
  });

  const brandHomeLink = document.getElementById("brand-home-link");
  if (brandHomeLink) {
    brandHomeLink.addEventListener("click", function (e) {
      e.preventDefault();
      switchDashboardView("view-overview");
    });
  }

  window.addEventListener("hashchange", function () {
    const mappedView = resolveViewIdFromUrlHash(window.location.hash);
    if (mappedView && mappedView !== currentActiveViewId) {
      switchDashboardView(mappedView, { skipHashUpdate: true });
    }
  });

  // 2. Nút Đăng xuất chuẩn qua ./auth.js (có bảo vệ khi đang làm bài thi thử)
  async function handleStudentLogoutClick(triggerBtn) {
    if (mockExamIsRunning) {
      const confirmLogout = window.confirm(
        "Bạn đang trong thời gian làm bài thi thử. Đăng xuất bây giờ sẽ hủy bài làm hiện tại. Bạn có chắc chắn muốn đăng xuất?"
      );
      if (!confirmLogout) return;
      stopMockExamTimer();
      mockExamIsRunning = false;
      clearActiveMockExamSession();
    }
    if (triggerBtn) triggerBtn.disabled = true;
    await logoutStudent();
  }

  const guardLogoutBtn = document.getElementById("guard-logout-btn");
  if (guardLogoutBtn) {
    guardLogoutBtn.addEventListener("click", function () {
      handleStudentLogoutClick(guardLogoutBtn);
    });
  }

  const settingsLogoutBtn = document.getElementById("settings-logout-btn");
  if (settingsLogoutBtn) {
    settingsLogoutBtn.addEventListener("click", function () {
      handleStudentLogoutClick(settingsLogoutBtn);
    });
  }

  // Cảnh báo trình duyệt khi người học tải lại trang hoặc đóng tab lúc đang thi thử dở hoặc test chẩn đoán
  window.addEventListener("beforeunload", function () {
    if (mockExamIsRunning) {
      persistActiveMockExamToSession();
    }
    if (placementModalState.isRunning && !placementModalState.submitted) {
      persistDiagnosticDraftToSession();
    }
  });

  // 3. Nút tải lại tiến độ mới nhất từ Firestore ở Tab 5
  const fetchBtn = document.getElementById("fetch-progress-btn");
  if (fetchBtn) {
    fetchBtn.addEventListener("click", async function () {
      if (!activeStudentUser) return;
      studentProgressMap = await fetchStudentProgress(activeStudentUser.uid);
      hydrateCompletedLessonsFromProgress(studentProgressMap);
      await Promise.all([
        loadProgressionStateForUser(activeStudentUser.uid),
        loadStudyStreakForUser(activeStudentUser.uid),
        loadMockExamHistoryFromFirestore()
      ]);
      refreshProgressionUI();
      updateProgressCounters();
      renderLearningJourneyView();
      showFriendlyBanner("✓ Đã đồng bộ tiến độ lên đám mây thành công!", "info");
    });
  }

  // 4. Nút thao tác nhanh ở Tab 1
  const quickOpenMaterialsBtn = document.getElementById("hero-start-learning-btn");
  const quickOpenPracticeBtn = document.getElementById("overview-open-practice-btn");
  if (quickOpenMaterialsBtn) {
    quickOpenMaterialsBtn.addEventListener("click", function () {
      const targetId = (currentLessonId && isLessonUnlocked(currentLessonId))
        ? currentLessonId
        : getFirstUnlockedIncompleteLesson();
      if (targetId && targetId !== currentLessonId) {
        selectLesson(targetId);
      }
      switchDashboardView("view-materials");
    });
  }
  if (quickOpenPracticeBtn) {
    quickOpenPracticeBtn.addEventListener("click", function () {
      switchDashboardView("view-practice");
    });
  }

  // 5. Thanh mạch tiến độ ngang, Lưới bài học "BẮT ĐẦU TỪ ĐÂY" & Lộ trình 3 Chương (có kiểm tra Khóa mềm)
  const roadmapRailNodes = document.getElementById("overview-roadmap-nodes");
  if (roadmapRailNodes) {
    roadmapRailNodes.addEventListener("click", function (e) {
      const nodeBtn = e.target.closest("[data-roadmap-lesson]");
      if (!nodeBtn) return;
      const targetLessonId = nodeBtn.getAttribute("data-roadmap-lesson");
      if (targetLessonId) {
        attemptOpenLesson(targetLessonId, { switchView: true });
      }
    });
  }

  const pathwayGrid = document.getElementById("overview-pathway-grid");
  if (pathwayGrid) {
    pathwayGrid.addEventListener("click", function (e) {
      const card = e.target.closest("[data-pathway-lesson]");
      if (!card) return;
      const targetLessonId = card.getAttribute("data-pathway-lesson");
      if (targetLessonId) {
        attemptOpenLesson(targetLessonId, { switchView: true });
      }
    });
  }

  const roadmapSection = document.getElementById("view-roadmap");
  if (roadmapSection) {
    roadmapSection.addEventListener("click", function (e) {
      const btn = e.target.closest(".select-chapter-shortcut");
      if (!btn) return;
      const targetLesson = btn.getAttribute("data-lesson-target");
      if (targetLesson) {
        attemptOpenLesson(targetLesson, { switchView: true });
      }
    });
  }

  // 6. Thanh điều hướng chuyên đề ngang ở Tab 2 (có kiểm tra Khóa mềm)
  const lessonSelectEl = document.getElementById("lesson-selector-dropdown");
  if (lessonSelectEl) {
    lessonSelectEl.addEventListener("change", function () {
      const chosenLessonId = lessonSelectEl.value;
      attemptOpenLesson(chosenLessonId, {
        switchView: false,
        onBlocked: function () {
          lessonSelectEl.value = currentLessonId;
        }
      });
    });
  }

  const prevLessonBtn = document.getElementById("prev-lesson-btn");
  if (prevLessonBtn) {
    prevLessonBtn.addEventListener("click", function () {
      const keys = getLessonKeys();
      const idx = keys.indexOf(currentLessonId);
      if (idx > 0) {
        attemptOpenLesson(keys[idx - 1], { switchView: false });
      }
    });
  }

  const nextLessonBtn = document.getElementById("next-lesson-btn");
  if (nextLessonBtn) {
    nextLessonBtn.addEventListener("click", function () {
      const keys = getLessonKeys();
      const idx = keys.indexOf(currentLessonId);
      if (idx !== -1 && idx < keys.length - 1) {
        attemptOpenLesson(keys[idx + 1], { switchView: false });
      }
    });
  }

  const completeBtn = document.getElementById("toggle-complete-lesson-btn");
  if (completeBtn) {
    completeBtn.addEventListener("click", handleToggleCompleteLesson);
  }

  document.querySelectorAll(".tab-trigger-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const mode = btn.getAttribute("data-material-mode") || btn.getAttribute("data-tab-target");
      activateMaterialTab(mode);
    });
  });

  // 7. Thanh điều khiển Native PDF.js Multi-Source Viewer (Slide & Giáo trình)
  const prevSlideBtn = document.getElementById("pdf-prev-page-btn");
  const nextSlideBtn = document.getElementById("pdf-next-page-btn");
  const pageInputEl = document.getElementById("pdf-page-input");
  const zoomInBtn = document.getElementById("pdf-zoom-in-btn");
  const zoomOutBtn = document.getElementById("pdf-zoom-out-btn");
  const zoomResetBtn = document.getElementById("pdf-zoom-level-text");
  const fullscreenBtn = document.getElementById("pdf-fullscreen-btn");
  const slideViewerCard = document.getElementById("native-slide-viewer-container");

  if (prevSlideBtn) {
    prevSlideBtn.addEventListener("click", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      if (entry.currentPage > 1) {
        resetPdfStageScroll(false);
        queueRenderSlidePage(entry.currentPage - 1, true, activePdfSource);
      }
    });
  }
  if (nextSlideBtn) {
    nextSlideBtn.addEventListener("click", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      if (entry.currentPage < entry.totalPages) {
        resetPdfStageScroll(false);
        queueRenderSlidePage(entry.currentPage + 1, true, activePdfSource);
      }
    });
  }
  if (pageInputEl) {
    pageInputEl.addEventListener("change", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      const val = parseInt(pageInputEl.value, 10);
      if (!isNaN(val)) {
        resetPdfStageScroll(false);
        queueRenderSlidePage(Math.max(1, Math.min(entry.totalPages, val)), true, activePdfSource);
      } else {
        pageInputEl.value = entry.currentPage;
      }
    });
    pageInputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        const entry = getPdfCacheEntry(activePdfSource);
        const val = parseInt(pageInputEl.value, 10);
        if (!isNaN(val)) {
          resetPdfStageScroll(false);
          queueRenderSlidePage(Math.max(1, Math.min(entry.totalPages, val)), true, activePdfSource);
        }
        pageInputEl.blur();
      }
    });
  }
  if (zoomInBtn) {
    zoomInBtn.addEventListener("click", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      entry.zoom = Math.min(2.25, Math.round((entry.zoom + 0.15) * 100) / 100);
      if (Math.abs(entry.zoom - 1) < 0.001) {
        entry.zoom = 1;
        resetPdfStageScroll(true);
      }
      queueRenderSlidePage(entry.currentPage, false, activePdfSource);
    });
  }
  if (zoomOutBtn) {
    zoomOutBtn.addEventListener("click", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      entry.zoom = Math.max(0.6, Math.round((entry.zoom - 0.15) * 100) / 100);
      if (Math.abs(entry.zoom - 1) < 0.001) {
        entry.zoom = 1;
        resetPdfStageScroll(true);
      }
      queueRenderSlidePage(entry.currentPage, false, activePdfSource);
    });
  }
  if (zoomResetBtn) {
    zoomResetBtn.addEventListener("click", function () {
      const entry = getPdfCacheEntry(activePdfSource);
      entry.zoom = 1;
      resetPdfStageScroll(true);
      queueRenderSlidePage(entry.currentPage, false, activePdfSource);
    });
  }
  if (fullscreenBtn && slideViewerCard) {
    fullscreenBtn.addEventListener("click", function () {
      if (!document.fullscreenElement) {
        if (slideViewerCard.requestFullscreen) {
          slideViewerCard.requestFullscreen().catch(function () {});
        }
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    });
  }

  document.addEventListener("fullscreenchange", function () {
    const inPdfFs = isPdfViewerFullscreen();
    if (fullscreenBtn) {
      fullscreenBtn.textContent = inPdfFs ? "⤓ Thoát Toàn màn hình" : "⛶ Toàn màn hình";
    }
    const triggerFullscreenRerender = function () {
      const entry = getPdfCacheEntry(activePdfSource);
      if (Math.abs(entry.zoom - 1) < 0.001) {
        resetPdfStageScroll(true);
      }
      if (isPdfSlidePanelVisible()) {
        queueRenderSlidePage(entry.currentPage, false, activePdfSource);
      }
    };
    setTimeout(function () {
      if (window.requestAnimationFrame) {
        window.requestAnimationFrame(triggerFullscreenRerender);
      } else {
        triggerFullscreenRerender();
      }
    }, 80);
    setTimeout(function () {
      if (!isPdfViewerFullscreen()) return;
      const stage = document.getElementById("pdf-canvas-stage");
      if (
        stage &&
        (stage.clientWidth !== lastRenderedFullscreenStageSize.width ||
          stage.clientHeight !== lastRenderedFullscreenStageSize.height)
      ) {
        triggerFullscreenRerender();
      }
    }, 220);
  });

  document.addEventListener("keydown", function (e) {
    const activeEl = document.activeElement;
    if (activeEl) {
      const tag = activeEl.tagName ? activeEl.tagName.toUpperCase() : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || activeEl.isContentEditable) {
        return;
      }
    }
    if (!isPdfSlidePanelVisible()) return;
    const entry = getPdfCacheEntry(activePdfSource);

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (entry.currentPage > 1) {
        resetPdfStageScroll(false);
        queueRenderSlidePage(entry.currentPage - 1, true, activePdfSource);
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (entry.currentPage < entry.totalPages) {
        resetPdfStageScroll(false);
        queueRenderSlidePage(entry.currentPage + 1, true, activePdfSource);
      }
    }
  });

  const debouncedSlideResizeHandler = debounce(function () {
    if (isPdfSlidePanelVisible()) {
      const entry = getPdfCacheEntry(activePdfSource);
      queueRenderSlidePage(entry.currentPage, false, activePdfSource);
    }
  }, 150);

  window.addEventListener("resize", debouncedSlideResizeHandler);

  // 8. Phòng luyện tập Trắc nghiệm & Nút AI Giải thích câu sai / Mở bài học gốc
  const quizContainer = document.getElementById("quiz-questions-container");
  if (quizContainer) {
    quizContainer.addEventListener("click", function (e) {
      const actionBtn = e.target.closest("[data-quiz-action]");
      if (!actionBtn) return;
      const action = actionBtn.getAttribute("data-quiz-action");
      const qId = actionBtn.getAttribute("data-question-id");

      if (action === "select-option") {
        if (quizAppState.checkedResults[qId]) return;
        const chosenOptKey = actionBtn.getAttribute("data-option-key");
        quizAppState.selectedAnswers[qId] = chosenOptKey;
        persistQuizSessionForUser();

        if (userSettings.instantQuizCheck) {
          handleCheckAnswer(qId);
          return;
        }

        const cardEl = document.getElementById("quiz-card-" + qId);
        if (cardEl) {
          cardEl.querySelectorAll(".quiz-option-btn").forEach(function (optBtn) {
            optBtn.classList.toggle("is-selected", optBtn.getAttribute("data-option-key") === chosenOptKey);
          });
          const statusEl = document.getElementById("feedback-status-" + qId);
          if (statusEl) {
            statusEl.className = "quiz-feedback-status";
            statusEl.textContent = 'Đã chọn phương án ' + chosenOptKey + ' — Ấn "Kiểm tra" để chấm điểm';
          }
        }
      } else if (action === "check-answer") {
        handleCheckAnswer(qId);
      } else if (action === "retry-question") {
        delete quizAppState.selectedAnswers[qId];
        delete quizAppState.checkedResults[qId];
        persistQuizSessionForUser();
        rerenderSingleQuestionCard(qId);
      } else if (action === "explain-mistake-ai") {
        const chosenKey = actionBtn.getAttribute("data-chosen-key") || "";
        handleExplainMistakeWithAI(qId, chosenKey, "ai-explain-single-" + qId, actionBtn);
      } else if (action === "open-related-lesson") {
        const lessonTarget = actionBtn.getAttribute("data-lesson-id") || "";
        openRelatedLessonById(lessonTarget);
      }
    });
  }

  const resetAllBtn = document.getElementById("reset-all-quiz-btn");
  if (resetAllBtn) {
    resetAllBtn.addEventListener("click", function () {
      quizAppState.selectedAnswers = {};
      quizAppState.checkedResults = {};
      quizAppState.countedAttemptChapters = {};
      persistQuizSessionForUser();
      renderQuizView();
    });
  }

  document.querySelectorAll(".quiz-filter-chap-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyQuizChapterFilter(btn.getAttribute("data-filter-chapter"));
    });
  });

  // 8A. Sự kiện Tab 2 Phòng luyện tập: Ngân hàng 66 câu Tự luận & Đáp án chuẩn
  document.querySelectorAll(".essay-filter-chap-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      essayChapterFilter = btn.getAttribute("data-essay-chapter") || "all";
      applyEssayFilterAndSearch(false);
    });
  });

  const essaySearchInput = document.getElementById("essay-search-input");
  const essaySearchClearBtn = document.getElementById("essay-search-clear-btn");
  const essayResetFilterBtn = document.getElementById("essay-reset-filter-btn");
  const essaySidebarListEl = document.getElementById("essay-questions-sidebar-list");
  const essayPromptSelect = document.getElementById("essay-prompt-select");
  const essayPrevBtn = document.getElementById("essay-prev-btn");
  const essayNextBtn = document.getElementById("essay-next-btn");
  const essayAnswerTextarea = document.getElementById("essay-student-answer");
  const toggleSampleBtn = document.getElementById("toggle-sample-answer-btn");
  const closeSampleBtn = document.getElementById("close-sample-answer-btn");
  const gradeEssayBtn = document.getElementById("grade-essay-ai-btn");

  const debouncedEssaySearch = debounce(function () {
    applyEssayFilterAndSearch(true);
  }, 100);

  if (essaySearchInput) {
    essaySearchInput.addEventListener("input", function () {
      essaySearchQuery = essaySearchInput.value;
      if (essaySearchClearBtn) {
        essaySearchClearBtn.classList.toggle("is-visible", essaySearchQuery.trim().length > 0);
      }
      debouncedEssaySearch();
    });
    essaySearchInput.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && essaySearchInput.value.length > 0) {
        essaySearchInput.value = "";
        essaySearchQuery = "";
        applyEssayFilterAndSearch(true);
      }
    });
  }

  if (essaySearchClearBtn && essaySearchInput) {
    essaySearchClearBtn.addEventListener("click", function () {
      essaySearchInput.value = "";
      essaySearchQuery = "";
      applyEssayFilterAndSearch(true);
      essaySearchInput.focus();
    });
  }

  if (essayResetFilterBtn) {
    essayResetFilterBtn.addEventListener("click", function () {
      essayChapterFilter = "all";
      essaySearchQuery = "";
      if (essaySearchInput) essaySearchInput.value = "";
      applyEssayFilterAndSearch(false);
    });
  }

  if (essaySidebarListEl) {
    essaySidebarListEl.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-essay-select-id]");
      if (!btn) return;
      selectEssayQuestion(btn.getAttribute("data-essay-select-id"), { scrollSidebarItem: false });
    });
  }

  if (essayPromptSelect) {
    essayPromptSelect.addEventListener("change", function () {
      selectEssayQuestion(essayPromptSelect.value, { scrollSidebarItem: true });
    });
  }

  if (essayPrevBtn) {
    essayPrevBtn.addEventListener("click", function () {
      const idx = essayFilteredList.findIndex(function (x) { return x.id === activeEssayQuestionId; });
      if (idx > 0) {
        selectEssayQuestion(essayFilteredList[idx - 1].id, { scrollSidebarItem: true });
      }
    });
  }

  if (essayNextBtn) {
    essayNextBtn.addEventListener("click", function () {
      const idx = essayFilteredList.findIndex(function (x) { return x.id === activeEssayQuestionId; });
      if (idx !== -1 && idx < essayFilteredList.length - 1) {
        selectEssayQuestion(essayFilteredList[idx + 1].id, { scrollSidebarItem: true });
      }
    });
  }

  const debouncedPersistEssayDraft = debounce(function () {
    persistEssayDraftsForUser();
  }, 250);

  if (essayAnswerTextarea) {
    essayAnswerTextarea.addEventListener("input", function () {
      if (activeEssayQuestionId) {
        essayDraftsByQuestion[activeEssayQuestionId] = essayAnswerTextarea.value;
        debouncedPersistEssayDraft();
      }
    });
  }

  if (toggleSampleBtn) {
    toggleSampleBtn.addEventListener("click", function () {
      setSampleAnswerVisibility(!isSampleAnswerVisible);
    });
  }

  if (closeSampleBtn) {
    closeSampleBtn.addEventListener("click", function () {
      setSampleAnswerVisibility(false);
    });
  }

  if (gradeEssayBtn) {
    gradeEssayBtn.addEventListener("click", evaluateEssayWithGeminiAI);
  }

  // 8B. Thanh chuyển đổi 4 chế độ trong Phòng luyện tập
  document.querySelectorAll(".practice-mode-tab-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const targetPane = btn.getAttribute("data-practice-mode");
      if (targetPane) switchPracticeMode(targetPane);
    });
  });

  // 8C. Sự kiện Tính năng 1: Thẻ ghi nhớ (Flashcards 3D + Vuốt cảm ứng + Phím tắt Space/←/→/1/2)
  document.querySelectorAll(".fc-chap-filter-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      fcChapterFilter = btn.getAttribute("data-fc-chapter") || "all";
      document.querySelectorAll(".fc-chap-filter-btn").forEach(function (b) {
        b.className = (b === btn) ? "btn btn-primary btn-sm fc-chap-filter-btn" : "btn btn-secondary btn-sm fc-chap-filter-btn";
      });
      fcCurrentIndex = 0;
      rebuildFlashcardsDeck(false);
    });
  });

  document.querySelectorAll(".fc-status-filter-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      fcStatusFilter = btn.getAttribute("data-fc-status") || "all";
      document.querySelectorAll(".fc-status-filter-btn").forEach(function (b) {
        b.className = (b === btn) ? "btn btn-primary btn-sm fc-status-filter-btn" : "btn btn-secondary btn-sm fc-status-filter-btn";
      });
      fcCurrentIndex = 0;
      rebuildFlashcardsDeck(false);
    });
  });

  const fcResetFilterBtn = document.getElementById("fc-reset-filter-btn");
  if (fcResetFilterBtn) {
    fcResetFilterBtn.addEventListener("click", function () {
      fcStatusFilter = "all";
      document.querySelectorAll(".fc-status-filter-btn").forEach(function (b) {
        const isAll = b.getAttribute("data-fc-status") === "all";
        b.className = isAll ? "btn btn-primary btn-sm fc-status-filter-btn" : "btn btn-secondary btn-sm fc-status-filter-btn";
      });
      fcCurrentIndex = 0;
      rebuildFlashcardsDeck(false);
    });
  }

  const fcScene = document.getElementById("fc-card-scene");
  const fcFlipBtn = document.getElementById("fc-flip-btn");
  const fcPrevBtn = document.getElementById("fc-prev-btn");
  const fcNextBtn = document.getElementById("fc-next-btn");
  const fcShuffleBtn = document.getElementById("fc-shuffle-btn");
  const fcMasteredBtn = document.getElementById("fc-mark-mastered-btn");
  const fcReviewBtn = document.getElementById("fc-mark-review-btn");

  if (fcScene) {
    fcScene.addEventListener("click", flipCurrentFlashcard);
    fcScene.addEventListener("touchstart", function (e) {
      if (e.changedTouches && e.changedTouches.length > 0) {
        fcTouchStartX = e.changedTouches[0].screenX;
        fcTouchStartY = e.changedTouches[0].screenY;
      }
    }, { passive: true });
    fcScene.addEventListener("touchend", function (e) {
      if (!e.changedTouches || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].screenX - fcTouchStartX;
      const dy = e.changedTouches[0].screenY - fcTouchStartY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0 && fcCurrentIndex < fcFilteredList.length - 1) {
          fcCurrentIndex += 1;
          fcIsFlipped = false;
          renderActiveFlashcard();
        } else if (dx > 0 && fcCurrentIndex > 0) {
          fcCurrentIndex -= 1;
          fcIsFlipped = false;
          renderActiveFlashcard();
        }
      }
    }, { passive: true });
  }
  if (fcFlipBtn) fcFlipBtn.addEventListener("click", flipCurrentFlashcard);
  if (fcPrevBtn) {
    fcPrevBtn.addEventListener("click", function () {
      if (fcCurrentIndex > 0) {
        fcCurrentIndex -= 1;
        fcIsFlipped = false;
        renderActiveFlashcard();
      }
    });
  }
  if (fcNextBtn) {
    fcNextBtn.addEventListener("click", function () {
      if (fcCurrentIndex < fcFilteredList.length - 1) {
        fcCurrentIndex += 1;
        fcIsFlipped = false;
        renderActiveFlashcard();
      }
    });
  }
  if (fcShuffleBtn) {
    fcShuffleBtn.addEventListener("click", function () {
      fcCurrentIndex = 0;
      rebuildFlashcardsDeck(true);
    });
  }
  if (fcMasteredBtn) {
    fcMasteredBtn.addEventListener("click", function () {
      markCurrentFlashcardStatus("mastered");
    });
  }
  if (fcReviewBtn) {
    fcReviewBtn.addEventListener("click", function () {
      markCurrentFlashcardStatus("review");
    });
  }

  document.addEventListener("keydown", function (e) {
    if (currentActiveViewId !== "view-practice" || activePracticeModeId !== "practice-pane-flashcards") return;
    const activeEl = document.activeElement;
    if (activeEl) {
      const tag = activeEl.tagName ? activeEl.tagName.toUpperCase() : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || activeEl.isContentEditable) return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      flipCurrentFlashcard();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (fcCurrentIndex > 0) {
        fcCurrentIndex -= 1;
        fcIsFlipped = false;
        renderActiveFlashcard();
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (fcCurrentIndex < fcFilteredList.length - 1) {
        fcCurrentIndex += 1;
        fcIsFlipped = false;
        renderActiveFlashcard();
      }
    } else if (e.key === "1") {
      e.preventDefault();
      markCurrentFlashcardStatus("mastered");
    } else if (e.key === "2") {
      e.preventDefault();
      markCurrentFlashcardStatus("review");
    }
  });

  // 8D. Sự kiện Tính năng 2: Thi thử tổng hợp (Mock Exam 45 phút + Flag + Bottom Drawer + Review Filter)
  document.querySelectorAll(".mock-config-option").forEach(function (optBtn) {
    optBtn.addEventListener("click", function () {
      mockExamSelectedSize = parseInt(optBtn.getAttribute("data-exam-size"), 10) || 30;
      document.querySelectorAll(".mock-config-option").forEach(function (b) {
        b.classList.toggle("is-selected", b === optBtn);
      });
    });
  });

  const startMockBtn = document.getElementById("start-mock-exam-btn");
  if (startMockBtn) {
    startMockBtn.addEventListener("click", startMockExamSession);
  }

  const submitMockBtn = document.getElementById("submit-mock-exam-btn");
  if (submitMockBtn) {
    submitMockBtn.addEventListener("click", function () {
      submitAndGradeMockExam(false);
    });
  }

  const newMockBtn = document.getElementById("new-mock-exam-btn");
  if (newMockBtn) {
    newMockBtn.addEventListener("click", resetToMockExamSetup);
  }

  const openMockDrawerBtn = document.getElementById("open-mock-drawer-btn");
  const closeMockDrawerBtn = document.getElementById("close-mock-drawer-btn");
  const mockDrawerBackdrop = document.getElementById("mock-drawer-backdrop");
  if (openMockDrawerBtn) {
    openMockDrawerBtn.addEventListener("click", function () { setMockBottomDrawerOpen(true); });
  }
  if (closeMockDrawerBtn) {
    closeMockDrawerBtn.addEventListener("click", function () { setMockBottomDrawerOpen(false); });
  }
  if (mockDrawerBackdrop) {
    mockDrawerBackdrop.addEventListener("click", function () { setMockBottomDrawerOpen(false); });
  }

  const mockQuestionsContainer = document.getElementById("mock-exam-questions-container");
  if (mockQuestionsContainer) {
    mockQuestionsContainer.addEventListener("click", function (e) {
      if (!mockExamIsRunning) return;

      const flagBtn = e.target.closest("[data-mock-flag-id]");
      if (flagBtn) {
        const flagQId = flagBtn.getAttribute("data-mock-flag-id");
        const flagIdx = parseInt(flagBtn.getAttribute("data-mock-flag-idx"), 10);
        if (mockExamFlags[flagQId]) {
          delete mockExamFlags[flagQId];
        } else {
          mockExamFlags[flagQId] = true;
        }
        if (!isNaN(flagIdx)) mockExamActiveIdx = flagIdx;
        const isNowFlagged = Boolean(mockExamFlags[flagQId]);
        flagBtn.classList.toggle("is-flagged", isNowFlagged);
        flagBtn.textContent = isNowFlagged ? "🚩 Đã cắm cờ" : "🚩 Xem lại";
        renderMockExamPalette();
        persistActiveMockExamToSession();
        return;
      }

      const btn = e.target.closest("[data-mock-opt]");
      if (!btn) return;
      const qId = btn.getAttribute("data-mock-q-id");
      const qIdx = parseInt(btn.getAttribute("data-mock-q-idx"), 10);
      const optKey = btn.getAttribute("data-mock-opt");
      mockExamAnswers[qId] = optKey;
      mockExamActiveIdx = isNaN(qIdx) ? mockExamActiveIdx : qIdx;

      const card = document.getElementById("mock-q-card-" + qIdx);
      if (card) {
        card.querySelectorAll(".quiz-option-btn").forEach(function (b) {
          b.classList.toggle("is-selected", b.getAttribute("data-mock-opt") === optKey);
        });
      }
      renderMockExamPalette();
      persistActiveMockExamToSession();
    });
  }

  function handleJumpToMockQuestionIdx(idx) {
    if (isNaN(idx)) return;
    mockExamActiveIdx = idx;
    setMockBottomDrawerOpen(false);
    renderMockExamPalette();
    persistActiveMockExamToSession();
    const targetCard = document.getElementById("mock-q-card-" + idx);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const mockPaletteGrid = document.getElementById("mock-exam-palette-grid");
  if (mockPaletteGrid) {
    mockPaletteGrid.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-mock-jump-idx]");
      if (!btn) return;
      handleJumpToMockQuestionIdx(parseInt(btn.getAttribute("data-mock-jump-idx"), 10));
    });
  }

  const mockDrawerPaletteGrid = document.getElementById("mock-exam-drawer-palette-grid");
  if (mockDrawerPaletteGrid) {
    mockDrawerPaletteGrid.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-mock-jump-idx]");
      if (!btn) return;
      handleJumpToMockQuestionIdx(parseInt(btn.getAttribute("data-mock-jump-idx"), 10));
    });
  }

  const mockReviewFilterBar = document.getElementById("mock-review-filter-bar");
  if (mockReviewFilterBar) {
    mockReviewFilterBar.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-mock-review-filter]");
      if (!btn) return;
      mockReviewFilter = btn.getAttribute("data-mock-review-filter") || "all";
      renderMockExamReviewList();
    });
  }

  const mockReviewContainer = document.getElementById("mock-exam-review-container");
  if (mockReviewContainer) {
    mockReviewContainer.addEventListener("click", function (e) {
      const actionBtn = e.target.closest("[data-mock-review-action]");
      if (!actionBtn) return;
      const act = actionBtn.getAttribute("data-mock-review-action");
      if (act === "explain-mistake-ai") {
        const qId = actionBtn.getAttribute("data-question-id") || "";
        const chosenKey = actionBtn.getAttribute("data-chosen-key") || "";
        handleExplainMistakeWithAI(qId, chosenKey, "ai-explain-mock-" + qId, actionBtn);
      } else if (act === "open-related-lesson") {
        openRelatedLessonById(actionBtn.getAttribute("data-lesson-id") || "");
      } else if (act === "show-all-review") {
        mockReviewFilter = "all";
        renderMockExamReviewList();
      }
    });
  }

  const mockHistoryListEl = document.getElementById("mock-exam-history-list");
  if (mockHistoryListEl) {
    mockHistoryListEl.addEventListener("click", function (e) {
      const viewBtn = e.target.closest("[data-mock-history-id]");
      if (!viewBtn) return;
      const hid = viewBtn.getAttribute("data-mock-history-id") || "";
      if (hid) openMockHistoryFeedbackViewer(hid);
    });
  }

  const mockHistoryCloseBtn = document.getElementById("mock-history-feedback-close-btn");
  if (mockHistoryCloseBtn) {
    mockHistoryCloseBtn.addEventListener("click", function () {
      const viewerEl = document.getElementById("mock-history-feedback-viewer");
      if (viewerEl) viewerEl.style.display = "none";
    });
  }

  ["mock-exam-ai-report-container", "mock-history-feedback-body"].forEach(function (hostId) {
    const hostEl = document.getElementById(hostId);
    if (!hostEl) return;
    hostEl.addEventListener("click", function (e) {
      const ctaBtn = e.target.closest("[data-mock-open-priority-chapter]");
      if (!ctaBtn) return;
      const chapNum = parseInt(ctaBtn.getAttribute("data-mock-open-priority-chapter"), 10) || 1;
      openPriorityChapterFromMockExam(chapNum);
    });
  });

  // 8E. Sự kiện Tính năng 4: Nút Tiếp tục đọc dở & Khung Ghi chú cá nhân
  const resumeBtn = document.getElementById("resume-reading-btn");
  if (resumeBtn) {
    resumeBtn.addEventListener("click", handleResumeReadingClick);
  }

  // 8E2. Sự kiện Biểu đồ chuỗi hoạt động theo tháng (GitHub Contribution Style)
  const activityPrevMonthBtn = document.getElementById("activity-prev-month-btn");
  const activityNextMonthBtn = document.getElementById("activity-next-month-btn");
  const activityCalendarGrid = document.getElementById("activity-calendar-grid");
  const activityDayDetailBar = document.getElementById("activity-selected-day-detail");

  if (activityPrevMonthBtn) {
    activityPrevMonthBtn.addEventListener("click", function () {
      if (activityViewMonth === 0) {
        activityViewMonth = 11;
        activityViewYear -= 1;
      } else {
        activityViewMonth -= 1;
      }
      activitySelectedDateKey = "";
      renderMonthlyActivityHeatmap();
    });
  }

  if (activityNextMonthBtn) {
    activityNextMonthBtn.addEventListener("click", function () {
      const now = new Date();
      if (
        activityViewYear > now.getFullYear() ||
        (activityViewYear === now.getFullYear() && activityViewMonth >= now.getMonth())
      ) {
        return;
      }
      if (activityViewMonth === 11) {
        activityViewMonth = 0;
        activityViewYear += 1;
      } else {
        activityViewMonth += 1;
      }
      activitySelectedDateKey = "";
      renderMonthlyActivityHeatmap();
    });
  }

  if (activityCalendarGrid) {
    activityCalendarGrid.addEventListener("click", function (e) {
      const cell = e.target.closest(".activity-day-cell[data-date-key]");
      if (!cell) return;
      activitySelectedDateKey = cell.getAttribute("data-date-key") || "";
      activityCalendarGrid.querySelectorAll(".activity-day-cell[data-date-key]").forEach(function (el) {
        el.classList.toggle("is-selected", el === cell);
      });
      if (activityDayDetailBar) {
        activityDayDetailBar.textContent = cell.getAttribute("data-tooltip") || "";
      }
    });

    function previewDayCellDetail(e) {
      const cell = e.target.closest(".activity-day-cell[data-date-key]");
      if (!cell || !activityDayDetailBar) return;
      const tip = cell.getAttribute("data-tooltip");
      if (tip) activityDayDetailBar.textContent = tip;
    }
    activityCalendarGrid.addEventListener("mouseover", previewDayCellDetail);
    activityCalendarGrid.addEventListener("focusin", previewDayCellDetail);
  }

  const saveNoteBtn = document.getElementById("save-lesson-note-btn");
  const noteTextarea = document.getElementById("lesson-personal-note-input");
  const debouncedSaveNote = debounce(function () {
    savePersonalNoteForCurrentLesson(false);
  }, 900);
  if (saveNoteBtn) {
    saveNoteBtn.addEventListener("click", function () {
      savePersonalNoteForCurrentLesson(true);
    });
  }
  if (noteTextarea) {
    noteTextarea.addEventListener("input", function () {
      if (currentLessonId) {
        noteInputDirtyByLesson[currentLessonId] = true;
        setNoteStatusMessage("⏳ Đang lưu ghi chú lên đám mây...", "saving");
        debouncedSaveNote();
      }
    });
    noteTextarea.addEventListener("blur", function () {
      savePersonalNoteForCurrentLesson(false);
    });
  }

  // 8F. Sự kiện Tính năng 5: Thanh tìm kiếm nhanh khái niệm (Ctrl+K, ↑/↓/Enter, <mark>)
  const searchWrapper = document.getElementById("header-search-wrapper");
  const searchInput = document.getElementById("global-instant-search-input");
  const searchClearBtn = document.getElementById("global-search-clear-btn");
  const searchKbdHint = document.getElementById("header-search-kbd-hint");
  const searchDropdown = document.getElementById("global-search-dropdown");

  const debouncedGlobalInstantSearch = debounce(function (queryValue) {
    performGlobalInstantSearch(queryValue);
  }, 150);

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      const val = searchInput.value;
      const hasText = val.trim().length > 0;
      if (searchClearBtn) searchClearBtn.classList.toggle("is-visible", hasText);
      if (searchKbdHint) searchKbdHint.classList.toggle("is-hidden", hasText);
      if (!hasText) {
        closeGlobalSearchDropdown();
        return;
      }
      debouncedGlobalInstantSearch(val);
    });
    searchInput.addEventListener("focus", function () {
      if (searchInput.value.trim().length > 0) {
        performGlobalInstantSearch(searchInput.value);
      }
    });
    searchInput.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeGlobalSearchDropdown();
        searchInput.blur();
        return;
      }
      if (!searchDropdown || !searchDropdown.classList.contains("is-open")) return;
      const items = searchDropdown.querySelectorAll(".search-result-item");
      if (!items || items.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        searchKeyboardActiveIdx = (searchKeyboardActiveIdx + 1) % items.length;
        syncSearchKeyboardHighlight();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        searchKeyboardActiveIdx = (searchKeyboardActiveIdx - 1 + items.length) % items.length;
        syncSearchKeyboardHighlight();
      } else if (e.key === "Enter") {
        e.preventDefault();
        const targetBtn = items[searchKeyboardActiveIdx >= 0 ? searchKeyboardActiveIdx : 0];
        if (targetBtn) {
          handleGlobalSearchResultSelect(
            targetBtn.getAttribute("data-search-type"),
            targetBtn.getAttribute("data-search-id")
          );
          searchInput.blur();
        }
      }
    });
  }

  if (searchClearBtn && searchInput) {
    searchClearBtn.addEventListener("click", function () {
      searchInput.value = "";
      searchClearBtn.classList.remove("is-visible");
      if (searchKbdHint) searchKbdHint.classList.remove("is-hidden");
      closeGlobalSearchDropdown();
      searchInput.focus();
    });
  }

  if (searchDropdown) {
    searchDropdown.addEventListener("click", function (e) {
      const itemBtn = e.target.closest("[data-search-type]");
      if (!itemBtn) return;
      handleGlobalSearchResultSelect(
        itemBtn.getAttribute("data-search-type"),
        itemBtn.getAttribute("data-search-id")
      );
    });
  }

  document.addEventListener("click", function (e) {
    if (searchWrapper && !searchWrapper.contains(e.target)) {
      closeGlobalSearchDropdown();
    }
  });

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (searchInput) {
        searchInput.focus();
        searchInput.select();
      }
      return;
    }

    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const activeEl = document.activeElement;
      const tag = activeEl && activeEl.tagName ? activeEl.tagName.toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !(activeEl && activeEl.isContentEditable)) {
        e.preventDefault();
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
        return;
      }
    }

    if (e.key === "Escape") {
      if (aiTutorState.isOpen && aiTutorState.isFullscreen) {
        setAiTutorFullscreen(false);
        return;
      }
      closeGlobalSearchDropdown();
      setMobileSidebarOpen(false);
      setMockBottomDrawerOpen(false);
      setDiagnosticDrawerOpen(false);
      if (softLockModalContext.isOpen) {
        closeSoftLockModal();
      }
      if (placementModalState.isOpen && placementModalState.mode !== "diagnostic") {
        closePlacementOnboardingModal();
      }
      if (socraticVivaState.isOpen) {
        closeSocraticVivaModal();
      }
    }
  });

  // 9. Menu Mobile & Lớp phủ nền mờ (Backdrop)
  const mobileToggle = document.getElementById("mobile-menu-toggle");
  const sidebarEl = document.getElementById("main-nav-menu");
  const sidebarBackdrop = document.getElementById("sidebar-mobile-backdrop");
  if (mobileToggle && sidebarEl) {
    mobileToggle.addEventListener("click", function () {
      const nextOpen = !sidebarEl.classList.contains("is-open");
      setMobileSidebarOpen(nextOpen);
    });
  }
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener("click", function () {
      setMobileSidebarOpen(false);
    });
  }

  // 10. Sự kiện Bộ chọn Chuyên ngành (Header, Popup AI & Bạn Đồng Hành)
  const headerMajorSelect = document.getElementById("student-major-select");
  const tutorMajorSelect = document.getElementById("ai-tutor-major-select");
  const companionMajorSelect = document.getElementById("companion-major-select");
  if (headerMajorSelect) {
    headerMajorSelect.addEventListener("change", function () {
      handleStudentMajorChange(headerMajorSelect.value);
    });
  }
  if (tutorMajorSelect) {
    tutorMajorSelect.addEventListener("change", function () {
      handleStudentMajorChange(tutorMajorSelect.value);
    });
  }
  if (companionMajorSelect) {
    companionMajorSelect.addEventListener("change", function () {
      handleStudentMajorChange(companionMajorSelect.value);
    });
  }

  // 11. Sự kiện Widget Cú Phi, Toàn màn hình & Bong bóng thoại cổ vũ
  const aiFabBtn = document.getElementById("ai-tutor-fab-btn");
  const aiFullscreenBtn = document.getElementById("ai-tutor-fullscreen-btn");
  const aiOpenCompanionBtn = document.getElementById("ai-tutor-open-companion-btn");
  const aiCloseBtn = document.getElementById("ai-tutor-close-btn");
  const aiClearBtn = document.getElementById("ai-tutor-clear-btn");
  const aiChipsWrap = document.getElementById("ai-tutor-chips");
  const aiMessagesWrap = document.getElementById("ai-tutor-messages");
  const aiForm = document.getElementById("ai-tutor-form");
  const aiInput = document.getElementById("ai-tutor-input");
  const speechOpenBtn = document.getElementById("cuphi-speech-open-btn");
  const speechNextBtn = document.getElementById("cuphi-speech-next-btn");
  const speechCloseBtn = document.getElementById("cuphi-speech-close-btn");

  if (aiFabBtn) {
    aiFabBtn.addEventListener("click", function () {
      setAiTutorPanelOpen(!aiTutorState.isOpen);
    });
  }
  if (aiFullscreenBtn) {
    aiFullscreenBtn.addEventListener("click", function () {
      setAiTutorFullscreen(!aiTutorState.isFullscreen);
    });
  }
  if (aiOpenCompanionBtn) {
    aiOpenCompanionBtn.addEventListener("click", function () {
      switchDashboardView("view-companion");
    });
  }
  if (speechOpenBtn) {
    speechOpenBtn.addEventListener("click", function () {
      setChatWindowTab("cuphi", { skipFocus: true });
      setAiTutorPanelOpen(true);
    });
  }
  if (speechNextBtn) {
    speechNextBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      updateCuPhiSpeechBubble(cuPhiSpeechState.context, { cycleNext: true });
    });
  }
  if (speechCloseBtn) {
    speechCloseBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      cuPhiSpeechState.dismissed = true;
      syncCuPhiSpeechBubbleVisibility();
    });
  }
  if (aiCloseBtn) {
    aiCloseBtn.addEventListener("click", function () {
      setAiTutorPanelOpen(false);
    });
  }
  if (aiClearBtn) {
    aiClearBtn.addEventListener("click", async function () {
      if (aiTutorState.isSending) return;
      const lid = getActiveTutorLessonId();
      aiTutorState.historiesByLesson[lid] = [];
      await persistAiChatForLesson(lid);
      renderAiTutorWelcomeMessage();
    });
  }
  if (aiMessagesWrap) {
    aiMessagesWrap.addEventListener("click", function (e) {
      const pinBtn = e.target.closest("[data-ai-pin-idx]");
      if (!pinBtn) return;
      const idx = parseInt(pinBtn.getAttribute("data-ai-pin-idx"), 10);
      if (!isNaN(idx)) {
        pinAiResponseToLessonNote(idx, pinBtn);
      }
    });
  }
  if (aiChipsWrap) {
    aiChipsWrap.addEventListener("click", function (e) {
      const chip = e.target.closest("[data-ai-chip]");
      if (!chip || aiTutorState.isSending) return;
      const promptText = chip.getAttribute("data-ai-chip") || "";
      if (promptText) {
        sendAiTutorMessage(promptText);
      }
    });
  }
  if (aiForm) {
    aiForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (aiInput) {
        sendAiTutorMessage(aiInput.value);
      }
    });
  }
  if (aiInput) {
    aiInput.addEventListener("input", function () {
      aiInput.style.height = "auto";
      const nextHeight = Math.min(aiInput.scrollHeight, 112);
      aiInput.style.height = nextHeight + "px";
      aiInput.style.overflowY = aiInput.scrollHeight > 112 ? "auto" : "hidden";
    });
    aiInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendAiTutorMessage(aiInput.value);
      }
    });
  }

  // 11B. Sự kiện Không gian học chuyên biệt Mục 6. Bạn Đồng Hành (#view-companion)
  const compWorkspace = document.getElementById("companion-workspace");
  const compLessonSelect = document.getElementById("companion-lesson-select");
  const compVivaBtn = document.getElementById("companion-start-viva-btn");
  const compMistakesBtn = document.getElementById("companion-review-mistakes-btn");
  const compClearChatBtn = document.getElementById("companion-clear-chat-btn");
  const compOpenLessonBtn = document.getElementById("companion-open-lesson-btn");
  const compMessagesWrap = document.getElementById("companion-messages");
  const compChipsWrap = document.getElementById("companion-chips");
  const compForm = document.getElementById("companion-form");
  const compInput = document.getElementById("companion-input");

  if (compLessonSelect) {
    compLessonSelect.addEventListener("change", function () {
      aiTutorState.activeContextId = compLessonSelect.value || getActiveTutorLessonId();
      syncCompanionWorkspaceUI();
    });
  }
  if (compWorkspace) {
    compWorkspace.addEventListener("click", function (e) {
      const quickBtn = e.target.closest("[data-companion-prompt]");
      if (!quickBtn || aiTutorState.isSending) return;
      const promptText = quickBtn.getAttribute("data-companion-prompt") || "";
      if (promptText) {
        sendAiTutorMessage(promptText, { fromCompanion: true });
      }
    });
  }
  if (compVivaBtn) {
    compVivaBtn.addEventListener("click", function () {
      socraticVivaState.lessonId = getActiveRealLessonIdForViva();
      openSocraticVivaModal();
    });
  }
  if (compMistakesBtn) {
    compMistakesBtn.addEventListener("click", function () {
      if (aiTutorState.isSending) return;
      const validMistakes = getValidMistakeQuestionIdsList();
      if (validMistakes.length === 0) {
        sendAiTutorMessage(
          "Mình chưa có câu nào trong mục Câu hay làm sai. Cú Phi hãy chọn 1 câu trắc nghiệm hay gây bẫy kinh điển trong chuyên đề này để thử sức mình nhé!",
          { fromCompanion: true }
        );
        return;
      }
      const samplesText = validMistakes.slice(-3).map(function (qId, idx) {
        const qObj = ALL_QUIZ_QUESTIONS.find(function (item) { return item && item.id === qId; });
        if (!qObj) return "";
        return (idx + 1) + ". " + qObj.question + " (Đáp án đúng: " + qObj.correctAnswer + ")";
      }).filter(Boolean).join("\n");
      const promptMsg =
        "Mình đang có " + validMistakes.length + " câu hay làm sai. Cú Phi hãy giúp mình ôn lại bản chất & cách tránh bẫy của các câu gần đây nhé:\n" +
        samplesText;
      sendAiTutorMessage(promptMsg, { fromCompanion: true });
    });
  }
  if (compClearChatBtn) {
    compClearChatBtn.addEventListener("click", async function () {
      if (aiTutorState.isSending) return;
      const lid = getActiveTutorLessonId();
      const historyList = getTutorHistoryForLesson(lid);
      if (historyList.length > 0 && !window.confirm("Bạn muốn làm mới toàn bộ lịch sử trò chuyện ở chế độ/chuyên đề này?")) {
        return;
      }
      aiTutorState.historiesByLesson[lid] = [];
      await persistAiChatForLesson(lid);
      renderAiTutorWelcomeMessage();
      showFriendlyBanner("↻ Đã làm mới cuộc trò chuyện cùng Cú Phi.", "info", 2800);
    });
  }
  if (compOpenLessonBtn) {
    compOpenLessonBtn.addEventListener("click", function () {
      const targetId = getActiveRealLessonIdForViva();
      if (targetId && LESSONS_DATA[targetId]) {
        attemptOpenLesson(targetId, { switchView: true });
      } else {
        switchDashboardView("view-materials");
      }
    });
  }
  if (compMessagesWrap) {
    compMessagesWrap.addEventListener("click", function (e) {
      const pinBtn = e.target.closest("[data-ai-pin-idx]");
      if (!pinBtn) return;
      const idx = parseInt(pinBtn.getAttribute("data-ai-pin-idx"), 10);
      if (!isNaN(idx)) {
        pinAiResponseToLessonNote(idx, pinBtn);
      }
    });
  }
  if (compChipsWrap) {
    compChipsWrap.addEventListener("click", function (e) {
      const chip = e.target.closest("[data-companion-chip]");
      if (!chip || aiTutorState.isSending) return;
      const promptText = chip.getAttribute("data-companion-chip") || "";
      if (promptText) {
        sendAiTutorMessage(promptText, { fromCompanion: true });
      }
    });
  }
  if (compForm) {
    compForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (compInput) {
        sendAiTutorMessage(compInput.value, { fromCompanion: true });
      }
    });
  }
  if (compInput) {
    compInput.addEventListener("input", function () {
      compInput.style.height = "auto";
      const nextHeight = Math.min(compInput.scrollHeight, 140);
      compInput.style.height = nextHeight + "px";
      compInput.style.overflowY = compInput.scrollHeight > 140 ? "auto" : "hidden";
    });
    compInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendAiTutorMessage(compInput.value, { fromCompanion: true });
      }
    });
  }

  // 11C. Sự kiện Chuyển tab Cú Phi | Cộng đồng & Khung chat Cộng đồng realtime (Popup + 6. Bạn Đồng Hành)
  const popupChatTabs = document.getElementById("popup-chat-tabs");
  const compChatTabs = document.getElementById("companion-chat-tabs");
  const popupCommMessages = document.getElementById("popup-community-messages");
  const compCommMessages = document.getElementById("companion-community-messages");
  const popupCommReplyCancel = document.getElementById("popup-community-reply-cancel");
  const compCommReplyCancel = document.getElementById("companion-community-reply-cancel");
  const popupCommForm = document.getElementById("popup-community-form");
  const compCommForm = document.getElementById("companion-community-form");
  const popupCommInput = document.getElementById("popup-community-input");
  const compCommInput = document.getElementById("companion-community-input");

  [popupChatTabs, compChatTabs].forEach(function (tabsWrap) {
    if (!tabsWrap) return;
    tabsWrap.addEventListener("click", function (e) {
      const tabBtn = e.target.closest("[data-chat-tab]");
      if (!tabBtn) return;
      const nextTab = tabBtn.getAttribute("data-chat-tab") || "cuphi";
      setChatWindowTab(nextTab);
    });
  });

  if (popupCommMessages) {
    popupCommMessages.addEventListener("click", function (e) {
      handleCommunityListClick(e, popupCommMessages, popupCommInput);
    });
  }
  if (compCommMessages) {
    compCommMessages.addEventListener("click", function (e) {
      handleCommunityListClick(e, compCommMessages, compCommInput);
    });
  }

  [popupCommReplyCancel, compCommReplyCancel].forEach(function (cancelBtn) {
    if (!cancelBtn) return;
    cancelBtn.addEventListener("click", function () {
      setCommunityReplyTarget(null);
    });
  });

  [
    { input: popupCommInput, maxPx: 112 },
    { input: compCommInput, maxPx: 132 }
  ].forEach(function (item) {
    if (!item.input) return;
    item.input.addEventListener("input", function () {
      if (item.input.value.length > COMMUNITY_MAX_CHARS) {
        item.input.value = item.input.value.slice(0, COMMUNITY_MAX_CHARS);
      }
      communityChatState.draftText = item.input.value;
      autoResizeCommunityTextarea(item.input, item.maxPx);
      syncCommunityDraftAndControlsUI(item.input);
    });
    item.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        handleCommunityMessageSubmit();
      }
    });
  });

  [popupCommForm, compCommForm].forEach(function (formEl) {
    if (!formEl) return;
    formEl.addEventListener("submit", function (e) {
      e.preventDefault();
      handleCommunityMessageSubmit();
    });
  });

  window.addEventListener("beforeunload", function () {
    stopCommunityRealtimeSubscription();
  });

  syncCommunityDraftAndControlsUI();

  // 12. Sự kiện Phòng Vấn Đáp Socratic cùng Giám khảo AI
  const openVivaBtn = document.getElementById("open-socratic-viva-btn");
  const closeVivaBtn = document.getElementById("socratic-viva-close-btn");
  const restartVivaBtn = document.getElementById("socratic-viva-restart-btn");
  const vivaBackdrop = document.getElementById("socratic-viva-backdrop");
  const vivaForm = document.getElementById("socratic-viva-form");
  const vivaInput = document.getElementById("socratic-viva-input");
  const vivaResultCard = document.getElementById("socratic-viva-result-card");

  if (openVivaBtn) {
    openVivaBtn.addEventListener("click", openSocraticVivaModal);
  }
  if (closeVivaBtn) {
    closeVivaBtn.addEventListener("click", closeSocraticVivaModal);
  }
  if (vivaBackdrop) {
    vivaBackdrop.addEventListener("click", closeSocraticVivaModal);
  }
  if (restartVivaBtn) {
    restartVivaBtn.addEventListener("click", function () {
      if (socraticVivaState.isSending) return;
      resetSocraticVivaStateForLesson(getActiveRealLessonIdForViva());
      startSocraticVivaSession();
    });
  }
  if (vivaResultCard) {
    vivaResultCard.addEventListener("click", function (e) {
      const btn = e.target.closest('[data-viva-action="restart"]');
      if (!btn || socraticVivaState.isSending) return;
      resetSocraticVivaStateForLesson(getActiveRealLessonIdForViva());
      startSocraticVivaSession();
    });
  }
  if (vivaForm) {
    vivaForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (vivaInput) {
        submitSocraticVivaReply(vivaInput.value);
      }
    });
  }
  if (vivaInput) {
    vivaInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitSocraticVivaReply(vivaInput.value);
      }
    });
  }

  // 13. Sự kiện Luyện tập thích ứng (Quiz biến thể & Flashcard điểm yếu)
  const aiQuizDrillBtn = document.getElementById("ai-generate-quiz-drill-btn");
  const aiQuizDrillRegenBtn = document.getElementById("adaptive-quiz-drill-regen-btn");
  const aiQuizDrillCloseBtn = document.getElementById("adaptive-quiz-drill-close-btn");
  const aiQuizDrillList = document.getElementById("adaptive-quiz-drill-list");
  const aiFcDrillBtn = document.getElementById("ai-generate-fc-drill-btn");
  const aiFcClearBtn = document.getElementById("ai-clear-fc-drill-btn");

  if (aiQuizDrillBtn) {
    aiQuizDrillBtn.addEventListener("click", generateAdaptiveQuizDrill);
  }
  if (aiQuizDrillRegenBtn) {
    aiQuizDrillRegenBtn.addEventListener("click", generateAdaptiveQuizDrill);
  }
  if (aiQuizDrillCloseBtn) {
    aiQuizDrillCloseBtn.addEventListener("click", function () {
      adaptiveQuizDrillState.isVisible = false;
      renderAdaptiveQuizDrillSection();
    });
  }
  if (aiQuizDrillList) {
    aiQuizDrillList.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-drill-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-drill-action");
      const qId = btn.getAttribute("data-drill-q-id") || "";
      const qObj = adaptiveQuizDrillState.questions.find(function (item) { return item.id === qId; });
      if (!qObj) return;

      if (action === "select-option") {
        if (adaptiveQuizDrillState.checkedResults[qId]) return;
        const chosenOpt = btn.getAttribute("data-drill-opt") || "";
        adaptiveQuizDrillState.selectedAnswers[qId] = chosenOpt;
        if (userSettings.instantQuizCheck && chosenOpt) {
          const isInstantDrillRight = chosenOpt === qObj.correctAnswer;
          playStudySfx(isInstantDrillRight ? "correct" : "wrong");
          adaptiveQuizDrillState.checkedResults[qId] = {
            chosen: chosenOpt,
            isCorrect: isInstantDrillRight
          };
          renderAdaptiveQuizDrillSection();
          updateCuPhiSpeechBubble(isInstantDrillRight ? "correct" : "wrong", { forceShow: true });
          recordStudyActivityForStreak("quiz", 1);
          return;
        }
        renderAdaptiveQuizDrillSection();
      } else if (action === "check-answer") {
        const chosen = adaptiveQuizDrillState.selectedAnswers[qId];
        if (!chosen) {
          showFriendlyBanner("⚠ Vui lòng chọn một phương án (A, B, C hoặc D) trước khi Kiểm tra!", "warning", 3000);
          return;
        }
        const isDrillRight = chosen === qObj.correctAnswer;
        playStudySfx(isDrillRight ? "correct" : "wrong");
        adaptiveQuizDrillState.checkedResults[qId] = {
          chosen: chosen,
          isCorrect: isDrillRight
        };
        renderAdaptiveQuizDrillSection();
        updateCuPhiSpeechBubble(isDrillRight ? "correct" : "wrong", { forceShow: true });
        recordStudyActivityForStreak("quiz", 1);
      } else if (action === "retry-question") {
        delete adaptiveQuizDrillState.selectedAnswers[qId];
        delete adaptiveQuizDrillState.checkedResults[qId];
        renderAdaptiveQuizDrillSection();
      }
    });
  }

  if (aiFcDrillBtn) {
    aiFcDrillBtn.addEventListener("click", generateAdaptiveFlashcardsDrill);
  }
  if (aiFcClearBtn) {
    aiFcClearBtn.addEventListener("click", function () {
      aiGeneratedFlashcards = [];
      persistAiFlashcardsForUser();
      if (fcChapterFilter === "ai_weakness") {
        fcChapterFilter = "all";
        document.querySelectorAll(".fc-chap-filter-btn").forEach(function (b) {
          const isAll = b.getAttribute("data-fc-chapter") === "all";
          b.className = isAll ? "btn btn-primary btn-sm fc-chap-filter-btn" : "btn btn-secondary btn-sm fc-chap-filter-btn";
        });
      }
      rebuildFlashcardsDeck(false);
      showFriendlyBanner("Đã xóa các thẻ ghi nhớ AI tạo thêm.", "info", 3000);
    });
  }

  // 14. Sự kiện Modal Onboarding Placement kiểu Chess.com, Khóa mềm & Celebration Banner
  const overviewResetPlacementBtn = document.getElementById("overview-reset-placement-btn");
  const roadmapResetPlacementBtn = document.getElementById("roadmap-reset-placement-btn");
  if (overviewResetPlacementBtn) {
    overviewResetPlacementBtn.addEventListener("click", function () {
      openPlacementOnboardingModal({ isFirstTime: false });
    });
  }
  if (roadmapResetPlacementBtn) {
    roadmapResetPlacementBtn.addEventListener("click", function () {
      openPlacementOnboardingModal({ isFirstTime: false });
    });
  }

  const placementBackdrop = document.getElementById("placement-onboarding-backdrop");
  const placementCloseBtn = document.getElementById("placement-modal-close-btn");
  if (placementBackdrop) {
    placementBackdrop.addEventListener("click", function () {
      closePlacementOnboardingModal();
    });
  }
  if (placementCloseBtn) {
    placementCloseBtn.addEventListener("click", function () {
      closePlacementOnboardingModal();
    });
  }

  document.querySelectorAll(".placement-mode-tab-btn").forEach(function (tabBtn) {
    tabBtn.addEventListener("click", function () {
      switchPlacementModalMode(tabBtn.getAttribute("data-placement-mode"));
    });
  });

  document.querySelectorAll(".placement-level-card").forEach(function (cardBtn) {
    cardBtn.addEventListener("click", function () {
      const level = cardBtn.getAttribute("data-placement-level") || "ch1";
      applyPlacementSelection(level, { keepModalOpen: false, source: "quick" });
    });
  });

  const switchToDiagBtn = document.getElementById("placement-switch-to-diag-btn");
  const backToQuickBtn = document.getElementById("placement-back-to-quick-btn");
  const diagReshuffleBtn = document.getElementById("placement-diag-reshuffle-btn");
  const diagSubmitBtn = document.getElementById("placement-diag-submit-btn");
  const diagPaletteSubmitBtn = document.getElementById("placement-diag-palette-submit-btn");
  const diagQuestionsList = document.getElementById("placement-diag-questions-list");
  const diagPaletteBody = document.getElementById("placement-diag-palette-body");
  const diagDrawerPaletteBody = document.getElementById("placement-diag-drawer-palette-body");
  const diagOpenDrawerBtn = document.getElementById("placement-diag-open-drawer-btn");
  const diagCloseDrawerBtn = document.getElementById("placement-diag-close-drawer-btn");
  const diagDrawerBackdrop = document.getElementById("placement-diag-drawer-backdrop");
  const diagReviewFilterBar = document.getElementById("diag-review-filter-bar");
  const diagConfirmRoadmapBtn = document.getElementById("diag-confirm-roadmap-btn");
  const diagChooseModeABtn = document.getElementById("diag-choose-mode-a-btn");
  const diagAiReportBox = document.getElementById("diag-ai-report-container");
  const diagRetakeBtn = document.getElementById("diag-retake-btn");

  if (switchToDiagBtn) {
    switchToDiagBtn.addEventListener("click", function () {
      switchPlacementModalMode("diagnostic");
    });
  }
  if (backToQuickBtn) {
    backToQuickBtn.addEventListener("click", function () {
      switchPlacementModalMode("quick");
    });
  }
  if (diagReshuffleBtn) {
    diagReshuffleBtn.addEventListener("click", function () {
      const answeredCount = placementModalState.questions.filter(function (q) {
        return Boolean(placementModalState.answers[q.id]);
      }).length;
      if (answeredCount > 0) {
        const ok = window.confirm("Trộn bộ đề 45 câu mới sẽ xóa các phương án bạn đang chọn. Tiếp tục?");
        if (!ok) return;
      }
      buildPlacementDiagnosticQuestions();
    });
  }
  if (diagSubmitBtn) {
    diagSubmitBtn.addEventListener("click", function () {
      submitPlacementDiagnostic(false);
    });
  }
  if (diagPaletteSubmitBtn) {
    diagPaletteSubmitBtn.addEventListener("click", function () {
      submitPlacementDiagnostic(false);
    });
  }
  if (diagOpenDrawerBtn) {
    diagOpenDrawerBtn.addEventListener("click", function () {
      setDiagnosticDrawerOpen(true);
    });
  }
  if (diagCloseDrawerBtn) {
    diagCloseDrawerBtn.addEventListener("click", function () {
      setDiagnosticDrawerOpen(false);
    });
  }
  if (diagDrawerBackdrop) {
    diagDrawerBackdrop.addEventListener("click", function () {
      setDiagnosticDrawerOpen(false);
    });
  }
  if (diagPaletteBody) {
    diagPaletteBody.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-diag-jump-idx]");
      if (!btn) return;
      jumpToDiagnosticQuestion(parseInt(btn.getAttribute("data-diag-jump-idx"), 10));
    });
  }
  if (diagDrawerPaletteBody) {
    diagDrawerPaletteBody.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-diag-jump-idx]");
      if (!btn) return;
      jumpToDiagnosticQuestion(parseInt(btn.getAttribute("data-diag-jump-idx"), 10));
    });
  }
  if (diagQuestionsList) {
    diagQuestionsList.addEventListener("click", function (e) {
      if (placementModalState.submitted) return;

      const flagBtn = e.target.closest("[data-diag-flag-id]");
      if (flagBtn) {
        const flagQId = flagBtn.getAttribute("data-diag-flag-id");
        const flagIdx = parseInt(flagBtn.getAttribute("data-diag-flag-idx"), 10);
        if (placementModalState.flags[flagQId]) {
          delete placementModalState.flags[flagQId];
        } else {
          placementModalState.flags[flagQId] = true;
        }
        if (!isNaN(flagIdx)) placementModalState.activeIdx = flagIdx;
        const isNowFlagged = Boolean(placementModalState.flags[flagQId]);
        flagBtn.classList.toggle("is-flagged", isNowFlagged);
        flagBtn.textContent = isNowFlagged ? "🚩 Đã cắm cờ" : "🚩 Xem lại";
        const cardEl = document.getElementById("diag-q-card-" + flagIdx);
        if (cardEl) cardEl.classList.toggle("is-flagged", isNowFlagged);
        renderDiagnosticPalette();
        persistDiagnosticDraftToSession();
        return;
      }

      const optBtn = e.target.closest("[data-diag-q-id][data-diag-opt]");
      if (!optBtn) return;
      const qId = optBtn.getAttribute("data-diag-q-id");
      const qIdx = parseInt(optBtn.getAttribute("data-diag-q-idx"), 10);
      const optKey = optBtn.getAttribute("data-diag-opt");
      if (!qId || !optKey) return;

      placementModalState.answers[qId] = optKey;
      if (!isNaN(qIdx)) placementModalState.activeIdx = qIdx;

      const cardEl = document.getElementById("diag-q-card-" + qIdx);
      if (cardEl) {
        cardEl.classList.add("is-answered");
        cardEl.querySelectorAll(".placement-diag-opt-btn").forEach(function (btn) {
          btn.classList.toggle("is-selected", btn.getAttribute("data-diag-opt") === optKey);
        });
      }
      renderDiagnosticPalette();
      persistDiagnosticDraftToSession();
    });
  }
  if (diagReviewFilterBar) {
    diagReviewFilterBar.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-diag-review-filter]");
      if (!btn) return;
      placementModalState.reviewFilter = btn.getAttribute("data-diag-review-filter") || "all";
      renderDiagnosticReviewList();
    });
  }
  if (diagConfirmRoadmapBtn) {
    diagConfirmRoadmapBtn.addEventListener("click", confirmDiagnosticRoadmap);
  }
  if (diagChooseModeABtn) {
    diagChooseModeABtn.addEventListener("click", function () {
      switchPlacementModalMode("quick");
    });
  }
  if (diagAiReportBox) {
    diagAiReportBox.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-cuphi-open-priority-chapter]");
      if (!btn) return;
      const chapNum = parseInt(btn.getAttribute("data-cuphi-open-priority-chapter"), 10);
      openPriorityChapterFromDiagnostic(chapNum);
    });
  }
  if (diagRetakeBtn) {
    diagRetakeBtn.addEventListener("click", function () {
      buildPlacementDiagnosticQuestions();
    });
  }

  // 15. Sự kiện Góc đồng hành của Cú Phi trên Tổng quan & Không gian học liệu
  const cuPhiOverviewActionBtn = document.getElementById("cuphi-overview-action-btn");
  const cuPhiOverviewChatBtn = document.getElementById("cuphi-overview-chat-btn");
  const cuPhiMaterialsChatBtn = document.getElementById("cuphi-materials-chat-btn");

  if (cuPhiOverviewActionBtn) {
    cuPhiOverviewActionBtn.addEventListener("click", function () {
      const action = cuPhiOverviewActionBtn.getAttribute("data-cuphi-action") || "lesson";
      if (action === "mistakes") {
        switchDashboardView("view-practice");
        switchPracticeMode("practice-pane-single");
        applyQuizChapterFilter("mistakes");
        return;
      }
      if (action === "mock") {
        switchDashboardView("view-practice");
        switchPracticeMode("practice-pane-exam");
        return;
      }
      const targetLesson = cuPhiOverviewActionBtn.getAttribute("data-lesson-id") || getFirstUnlockedIncompleteLesson();
      if (targetLesson) {
        attemptOpenLesson(targetLesson, { switchView: true });
      } else {
        switchDashboardView("view-materials");
      }
    });
  }
  if (cuPhiOverviewChatBtn) {
    cuPhiOverviewChatBtn.addEventListener("click", function () {
      switchDashboardView("view-companion");
    });
  }
  if (cuPhiMaterialsChatBtn) {
    cuPhiMaterialsChatBtn.addEventListener("click", function () {
      setChatWindowTab("cuphi", { skipFocus: true });
      if (userSettings.showFloatingMascot) {
        setAiTutorPanelOpen(true);
      } else {
        switchDashboardView("view-companion");
      }
    });
  }

  // 16. Sự kiện Mục 7. Cài đặt, Nút Loa Topbar & Hệ thống Âm thanh Web Audio API
  function handleGlobalAutoplayUnlock(e) {
    if (!userSettings.bgmEnabled || studyAudioEngine.isPlayingBgm) return;
    const target = e && e.target && typeof e.target.closest === "function" ? e.target : null;
    if (target) {
      const switchWrap = target.closest(".settings-switch");
      const isBgmSwitchWrap = Boolean(switchWrap && switchWrap.querySelector("#setting-bgm-toggle"));
      if (
        target.closest("#topbar-bgm-toggle-btn") ||
        target.closest("#setting-bgm-toggle") ||
        target.closest('label[for="setting-bgm-toggle"]') ||
        target.closest("#settings-reset-defaults-btn") ||
        isBgmSwitchWrap
      ) {
        return;
      }
    }
    startStudyBgmFromGesture();
  }
  document.addEventListener("click", handleGlobalAutoplayUnlock, { passive: true });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") return;
    handleGlobalAutoplayUnlock(e);
  }, { passive: true });

  // Hiệu ứng tiếng bấm tinh tế (Click SFX) cho các nút tương tác (trừ nút chấm điểm đã phát hợp âm Đúng/Sai)
  document.addEventListener("click", function (e) {
    if (!userSettings.sfxEnabled) return;
    const target = e && e.target && typeof e.target.closest === "function" ? e.target : null;
    if (!target) return;
    const interactiveEl = target.closest("button, .settings-switch input");
    if (!interactiveEl || interactiveEl.disabled) return;

    const quizAction = interactiveEl.getAttribute("data-quiz-action") || "";
    const drillAction = interactiveEl.getAttribute("data-drill-action") || "";
    if (
      quizAction === "check-answer" ||
      drillAction === "check-answer" ||
      (userSettings.instantQuizCheck && (quizAction === "select-option" || drillAction === "select-option")) ||
      interactiveEl.id === "submit-mock-exam-btn" ||
      interactiveEl.id === "placement-diag-submit-btn" ||
      interactiveEl.id === "placement-diag-palette-submit-btn" ||
      interactiveEl.id === "setting-sfx-toggle"
    ) {
      return;
    }
    playStudySfx("click");
  }, { passive: true });

  const topbarBgmBtn = document.getElementById("topbar-bgm-toggle-btn");
  if (topbarBgmBtn) {
    topbarBgmBtn.addEventListener("click", function () {
      userSettings.bgmEnabled = !Boolean(userSettings.bgmEnabled);
      saveUserSettingsToStorage();
      if (userSettings.bgmEnabled) {
        startStudyBgmFromGesture();
      } else {
        stopStudyBgm(false);
      }
      syncAudioControlsUI();
    });
  }

  const themeOptBtns = Array.from(document.querySelectorAll(".settings-theme-opt[data-theme-mode]"));
  themeOptBtns.forEach(function (themeBtn, idx) {
    themeBtn.addEventListener("click", function () {
      const chosenMode = themeBtn.getAttribute("data-theme-mode") || "auto";
      userSettings.themeMode = chosenMode;
      saveUserSettingsToStorage();
      applyThemeFromSettings();
    });
    themeBtn.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowDown" && e.key !== "ArrowLeft" && e.key !== "ArrowUp") {
        return;
      }
      e.preventDefault();
      const step = (e.key === "ArrowRight" || e.key === "ArrowDown") ? 1 : -1;
      const nextBtn = themeOptBtns[(idx + step + themeOptBtns.length) % themeOptBtns.length];
      if (nextBtn) {
        nextBtn.focus();
        nextBtn.click();
      }
    });
  });

  const sfxToggleInput = document.getElementById("setting-sfx-toggle");
  if (sfxToggleInput) {
    sfxToggleInput.addEventListener("change", function () {
      userSettings.sfxEnabled = Boolean(sfxToggleInput.checked);
      saveUserSettingsToStorage();
      syncAudioControlsUI();
      if (userSettings.sfxEnabled) {
        playStudySfx("click");
      }
    });
  }

  const bgmToggleInput = document.getElementById("setting-bgm-toggle");
  if (bgmToggleInput) {
    bgmToggleInput.addEventListener("change", function () {
      userSettings.bgmEnabled = Boolean(bgmToggleInput.checked);
      saveUserSettingsToStorage();
      if (userSettings.bgmEnabled) {
        startStudyBgmFromGesture();
      } else {
        stopStudyBgm(false);
      }
      syncAudioControlsUI();
    });
  }

  const bgmPresetSelect = document.getElementById("setting-bgm-preset");
  if (bgmPresetSelect) {
    bgmPresetSelect.addEventListener("change", function () {
      userSettings.ambientPreset = normalizeAmbientPreset(bgmPresetSelect.value);
      saveUserSettingsToStorage();
      if (userSettings.bgmEnabled) {
        startStudyBgmFromGesture(true);
      } else {
        syncAudioControlsUI();
      }
    });
  }

  const bgmVolumeInput = document.getElementById("setting-bgm-volume");
  if (bgmVolumeInput) {
    bgmVolumeInput.addEventListener("input", function () {
      updateStudyBgmVolume(bgmVolumeInput.value);
    });
    bgmVolumeInput.addEventListener("change", function () {
      updateStudyBgmVolume(bgmVolumeInput.value);
    });
  }

  const mascotToggleInput = document.getElementById("setting-mascot-toggle");
  if (mascotToggleInput) {
    mascotToggleInput.addEventListener("change", function () {
      userSettings.showFloatingMascot = Boolean(mascotToggleInput.checked);
      saveUserSettingsToStorage();
      syncFloatingMascotVisibility();
      syncCuPhiSpeechBubbleVisibility();
    });
  }

  const instantQuizToggleInput = document.getElementById("setting-instant-quiz-toggle");
  if (instantQuizToggleInput) {
    instantQuizToggleInput.addEventListener("change", function () {
      userSettings.instantQuizCheck = Boolean(instantQuizToggleInput.checked);
      saveUserSettingsToStorage();
      syncQuizBannerModeDesc();
      renderQuizView();
      renderAdaptiveQuizDrillSection();
    });
  }

  const resetSettingsBtn = document.getElementById("settings-reset-defaults-btn");
  if (resetSettingsBtn) {
    resetSettingsBtn.addEventListener("click", function () {
      userSettings = Object.assign({}, DEFAULT_USER_SETTINGS);
      saveUserSettingsToStorage();
      stopStudyBgm(false);
      syncAllUserSettingsUI();
      syncCuPhiSpeechBubbleVisibility();
      renderQuizView();
      renderAdaptiveQuizDrillSection();
      showFriendlyBanner("↻ Đã khôi phục toàn bộ cài đặt về mặc định.", "info", 3200);
    });
  }

  const softLockBackdrop = document.getElementById("soft-lock-backdrop");
  const softLockCloseBtn = document.getElementById("soft-lock-close-btn");
  const softLockReturnBtn = document.getElementById("soft-lock-return-btn");
  const softLockBypassBtn = document.getElementById("soft-lock-bypass-btn");

  if (softLockBackdrop) softLockBackdrop.addEventListener("click", closeSoftLockModal);
  if (softLockCloseBtn) softLockCloseBtn.addEventListener("click", closeSoftLockModal);
  if (softLockReturnBtn) softLockReturnBtn.addEventListener("click", handleSoftLockReturnToOpenChapter);
  if (softLockBypassBtn) softLockBypassBtn.addEventListener("click", handleSoftLockBypassChapter);

  const mockQuickUnlockBtn = document.getElementById("mock-exam-quick-unlock-btn");
  if (mockQuickUnlockBtn) {
    mockQuickUnlockBtn.addEventListener("click", async function () {
      progressionState.initialized = true;
      progressionState.unlockedMaxChapter = 3;
      if (progressionState.startingLevel === "ch1") {
        progressionState.startingLevel = "all";
      }
      await persistProgressionState();
      refreshProgressionUI();
      showFriendlyBanner("🔓 Đã mở khóa cả 3 chương! Bạn đã sẵn sàng thi thử tổng hợp 45 phút.", "success", 4500);
    });
  }

  const celebrationGoBtn = document.getElementById("chapter-unlock-go-btn");
  const celebrationCloseBtn = document.getElementById("chapter-unlock-close-btn");
  if (celebrationGoBtn) {
    celebrationGoBtn.addEventListener("click", function () {
      const targetId = celebrationTargetLessonId;
      closeChapterUnlockCelebration();
      if (targetId && LESSONS_DATA[targetId]) {
        selectLesson(targetId);
        switchDashboardView("view-materials");
      }
    });
  }
  if (celebrationCloseBtn) {
    celebrationCloseBtn.addEventListener("click", closeChapterUnlockCelebration);
  }

  // Điểm danh đóng dấu hôm nay (Tab 1) & Sổ tay ghi chú tổng hợp 10 chuyên đề
  const checkinTodayBtn = document.getElementById("checkin-today-btn");
  if (checkinTodayBtn) {
    checkinTodayBtn.addEventListener("click", handleManualDailyCheckIn);
  }

  const overviewOpenNotebookBtn = document.getElementById("overview-open-notebook-btn");
  if (overviewOpenNotebookBtn) {
    overviewOpenNotebookBtn.addEventListener("click", openMasterNotebookModal);
  }

  const materialsOpenNotebookBtn = document.getElementById("materials-open-notebook-btn");
  if (materialsOpenNotebookBtn) {
    materialsOpenNotebookBtn.addEventListener("click", openMasterNotebookModal);
  }

  const notebookSearchInput = document.getElementById("master-notebook-search-input");
  const notebookSearchClearBtn = document.getElementById("master-notebook-search-clear-btn");
  if (notebookSearchInput) {
    notebookSearchInput.addEventListener("input", function () {
      masterNotebookState.searchQuery = notebookSearchInput.value;
      renderMasterNotebookModalList();
    });
  }
  if (notebookSearchClearBtn && notebookSearchInput) {
    notebookSearchClearBtn.addEventListener("click", function () {
      notebookSearchInput.value = "";
      masterNotebookState.searchQuery = "";
      renderMasterNotebookModalList();
      notebookSearchInput.focus();
    });
  }

  document.querySelectorAll("[data-notebook-filter]").forEach(function (filterBtn) {
    filterBtn.addEventListener("click", function () {
      const nextFilter = filterBtn.getAttribute("data-notebook-filter") === "filled" ? "filled" : "all";
      masterNotebookState.filterMode = nextFilter;
      renderMasterNotebookModalList();
    });
  });

  const notebookListEl = document.getElementById("master-notebook-list");
  if (notebookListEl) {
    notebookListEl.addEventListener("click", function (e) {
      const jumpBtn = e.target.closest("[data-notebook-jump-lesson]");
      if (!jumpBtn) return;
      const targetLessonId = jumpBtn.getAttribute("data-notebook-jump-lesson");
      if (targetLessonId) {
        handleJumpToLessonNoteFromNotebook(targetLessonId);
      }
    });
  }

  const notebookDownloadBtn = document.getElementById("master-notebook-download-btn");
  if (notebookDownloadBtn) {
    notebookDownloadBtn.addEventListener("click", downloadAllPersonalNotesAsTxt);
  }

}

/* ============================================================================
   KHỞI ĐỘNG ỨNG DỤNG & BẢO VỆ TRANG BẰNG FIREBASE AUTH GUARD (./auth.js)
   ============================================================================ */
document.addEventListener("DOMContentLoaded", function () {
  startAutoThemeClockWatcher();
  syncAllUserSettingsUI();
  hydrateCuPhiStaticAvatars();
  updateCuPhiSpeechBubble("welcome");
  renderCuPhiCompanionWidgets();
  renderCurrentDateFormatted();
  renderMonthlyActivityHeatmap();
  renderAchievementBadges();
  bindUIEventListeners();
  initSupportAndAccountFeatures();

  // Khôi phục tab đang mở từ URL Hash ngay khi tải trang (giữ nguyên tab khi nhấn F5)
  const initialHashView = resolveViewIdFromUrlHash(window.location.hash);
  if (initialHashView) {
    switchDashboardView(initialHashView, { skipSlideRender: true, skipRoadmapAnim: true });
  }

  initAuthStateObserver(async function (user, progressData) {
    activeStudentUser = user;
    isInitialLessonBootstrap = true;
    notesCacheByLesson = {};
    lastSavedNotesByLesson = {};
    noteInputDirtyByLesson = {};
    masterNotebookState.updatedAtByLesson = {};
    syncStudentIdentityUI(user);
    syncCommunitySubscriptionLifecycle();
    loadQuizSessionForUser(user.uid);
    loadEssayDraftsForUser(user.uid);
    loadMissingKeywordsForUser(user.uid);
    loadAiFlashcardsForUser(user.uid);

    // Tải song song dữ liệu môn học từ ./data.json và các trạng thái tự học cá nhân
    await Promise.all([
      loadDynamicCourseData("./data.json"),
      loadFlashcardStateForUser(user.uid),
      loadMistakeQuestionIdsForUser(user.uid),
      loadLastReadingStateForUser(user.uid),
      loadStudyStreakForUser(user.uid),
      loadStudentMajorForUser(user.uid),
      loadProgressionStateForUser(user.uid)
    ]);

    studentProgressMap = progressData || {};
    hydrateCompletedLessonsFromProgress(studentProgressMap);
    await reconcileProgressionAfterBootstrap(user.uid);
    rebuildFlashcardsDeck(false);
    loadMockExamHistoryFromFirestore();
    updateQuizFilterButtonsCount();
    applyQuizChapterFilter(currentQuizChapterFilter);
    updateEssayFilterButtonsCount();
    applyEssayFilterAndSearch(true);

    // Giữ isInitialLessonBootstrap = true khi nạp bài mặc định để KHÔNG ghi đè mất lastReadingState
    if (currentLessonId) {
      selectLesson(currentLessonId, { skipSaveReading: true });
    } else {
      updateProgressCounters();
      loadAiChatForLesson(getActiveTutorLessonId());
    }

    isInitialLessonBootstrap = false;
    renderResumeReadingBanner();
    renderLearningJourneyView();
    updateAiTutorContextBadge();
    syncCompanionWorkspaceUI();
    renderCuPhiCompanionWidgets();
    refreshProgressionUI();

    // Nếu sinh viên lỡ nhấn F5 khi đang thi thử dở hoặc test chẩn đoán dở, tự động khôi phục từ sessionStorage
    tryRestoreMockExamFromSession(user.uid);
    tryRestoreDiagnosticDraftFromSession(user.uid);

    // Kích hoạt animation lộ trình tiến độ chạy từ trái sang phải sau khi nạp xong tiến độ Firebase/localStorage
    if (currentActiveViewId === "view-overview") {
      triggerOverviewRoadmapAnimation();
    }
  });
});
