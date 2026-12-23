/**
 * ============================================================================
 * HỆ THỐNG E-LEARNING TRIẾT HỌC MÁC - LÊNIN (PHI1001)
 * File: auth.js (ES Module)
 * Nhiệm vụ:
 *   1. Xử lý Đăng nhập bằng Google Pop-up & Đăng xuất về ./index.html.
 *   2. Auth Guard cho dashboard.html: Kiểm tra onAuthStateChanged(auth, ...),
 *      đồng bộ hồ sơ users/{uid} và chuyển hướng về ./index.html nếu chưa đăng nhập.
 *   3. Đọc/ghi tiến độ học tập, điểm trắc nghiệm, điểm tự luận AI (tách riêng)
 *      và chuyên đề đã hoàn thành trên Cloud Firestore theo user.uid:
 *      - users/{user.uid}
 *      - users/{user.uid}/progress/{chapter_id}
 *   4. Cấp Firebase ID Token tươi (getFreshFirebaseIdToken) để gọi /api/ai an toàn.
 *   5. Hiển thị thông báo trạng thái thân thiện (#firebase-toast-banner).
 *   6. Xóa vĩnh viễn tài khoản (deleteStudentAccount): dọn dữ liệu users/{uid}/** trên Firestore,
 *      xóa tài khoản Firebase Auth (tự xác thực lại bằng Google khi cần) và dọn localStorage/sessionStorage.
 * ============================================================================
 */

import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  deleteUser,
  reauthenticateWithPopup
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { auth, db, googleProvider } from "./firebase-config.js";

/**
 * Danh mục 3 chương chuẩn của học phần Triết học Mác - Lênin (PHI1001)
 */
export const CURRICULUM_CHAPTERS = [
  {
    chapterId: "chuong_1",
    chapterNumber: "Chương 01",
    title: "Triết học và vai trò của triết học trong đời sống xã hội",
    targetQuestions: 15
  },
  {
    chapterId: "chuong_2",
    chapterNumber: "Chương 02",
    title: "Chủ nghĩa duy vật biện chứng",
    targetQuestions: 15
  },
  {
    chapterId: "chuong_3",
    chapterNumber: "Chương 03",
    title: "Chủ nghĩa duy vật lịch sử",
    targetQuestions: 15
  }
];

let currentAuthenticatedUser = null;
let friendlyBannerTimeoutId = null;

/**
 * Hiển thị thanh thông báo trạng thái thân thiện (#firebase-toast-banner)
 * @param {string} message - Nội dung thông báo
 * @param {"info"|"success"|"warning"} [type="info"] - Kiểu hiển thị
 * @param {number} [durationMs=5000] - Thời gian tự ẩn (ms), truyền 0 để giữ nguyên
 */
export function showFriendlyBanner(message, type = "info", durationMs = 5000) {
  if (typeof document === "undefined") return;
  const bannerEl = document.getElementById("firebase-toast-banner");
  if (!bannerEl) return;

  const allowedTypes = ["info", "success", "warning"];
  const safeType = allowedTypes.includes(type) ? type : "info";

  bannerEl.textContent = String(message || "");
  bannerEl.className = "firebase-toast-banner is-shown toast-" + safeType;

  if (friendlyBannerTimeoutId !== null) {
    clearTimeout(friendlyBannerTimeoutId);
    friendlyBannerTimeoutId = null;
  }

  if (typeof durationMs === "number" && durationMs > 0) {
    friendlyBannerTimeoutId = setTimeout(function () {
      bannerEl.classList.remove("is-shown");
      friendlyBannerTimeoutId = null;
    }, durationMs);
  }
}

/**
 * Bí danh tương thích ngược cho các thành phần gọi renderAuthStatusBanner
 */
export function renderAuthStatusBanner(message, type = "info", durationMs = 5000) {
  showFriendlyBanner(message, type, durationMs);
}

/**
 * Đồng bộ hồ sơ người dùng Google thật vào users/{user.uid}
 * @param {Object} user - Firebase User object
 */
export async function syncUserProfileToFirestore(user) {
  if (!db || !user || !user.uid) return;
  try {
    const userProfileRef = doc(db, "users", user.uid);
    await setDoc(
      userProfileRef,
      {
        uid: user.uid,
        displayName: user.displayName || "Sinh viên",
        email: user.email || "",
        photoURL: user.photoURL || "",
        lastLoginAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.error("[Auth Error] Không thể cập nhật hồ sơ người dùng trên Firestore:", err);
  }
}

/**
 * 1. Đăng nhập thủ công bằng Google Pop-up
 *    - Luôn bật hộp thoại chọn tài khoản Google (prompt: "select_account").
 *    - Đồng bộ hồ sơ người dùng vào users/{uid} ngay sau khi xác thực.
 * @returns {Promise<Object|null>} Firebase User nếu thành công, hoặc null nếu thất bại/hủy
 */
export async function loginWithGooglePopup() {
  if (!auth || !googleProvider) {
    showFriendlyBanner(
      "Hệ thống Firebase chưa sẵn sàng. Vui lòng kiểm tra cấu hình trong firebase-config.js.",
      "warning"
    );
    return null;
  }

  try {
    if (typeof googleProvider.setCustomParameters === "function") {
      googleProvider.setCustomParameters({ prompt: "select_account" });
    }

    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    currentAuthenticatedUser = user;

    await syncUserProfileToFirestore(user);

    showFriendlyBanner(
      "Đăng nhập thành công! Xin chào " + (user.displayName || user.email || "Sinh viên") + ".",
      "success"
    );
    return user;
  } catch (error) {
    console.error("[Auth Error] Lỗi khi đăng nhập Google Pop-up:", error);
    const errorMessage = error && error.message ? error.message : "Không thể xác thực tài khoản Google.";
    showFriendlyBanner("Đăng nhập không thành công: " + errorMessage, "warning");
    return null;
  }
}

/**
 * 2. Đăng xuất tài khoản Google và chuyển hướng thẳng về trang ./index.html
 */
export async function logoutStudent() {
  try {
    cleanupActiveCommunityListener();
    if (auth) {
      await signOut(auth);
    }
    currentAuthenticatedUser = null;
  } catch (error) {
    console.error("[Auth Error] Lỗi khi đăng xuất:", error);
  } finally {
    window.location.href = "./index.html";
  }
}

/* ============================================================================
   XÓA TÀI KHOẢN VĨNH VIỄN (Mục 7. Cài đặt → "Xóa tài khoản")
   ============================================================================ */

// Các subcollection con đã biết của users/{uid} (khớp firestore.rules)
const ACCOUNT_DATA_SUBCOLLECTIONS = ["learning_data", "notes", "ai_chats", "progress", "mock_exams"];
// Tiền tố khóa localStorage/sessionStorage do trang này tạo ra
const ACCOUNT_LOCAL_KEY_PREFIXES = ["triethoc_", "triet_hoc_"];
// Firebase yêu cầu đăng nhập "gần đây" cho thao tác nhạy cảm; xác thực lại sớm nếu phiên đã cũ hơn mốc này
const RECENT_SIGN_IN_WINDOW_MS = 4 * 60 * 1000;
const FIRESTORE_BATCH_DELETE_LIMIT = 400;

async function deleteDocRefsInBatches(refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_DELETE_LIMIT) {
    const batch = writeBatch(db);
    refs.slice(i, i + FIRESTORE_BATCH_DELETE_LIMIT).forEach(function (ref) {
      batch.delete(ref);
    });
    await batch.commit();
  }
}

/**
 * Xóa toàn bộ document con đã biết trong users/{uid}/{learning_data|notes|ai_chats|progress|mock_exams}
 * rồi xóa document hồ sơ users/{uid}. Phải chạy TRƯỚC khi xóa tài khoản Auth (sau đó không còn quyền).
 */
export async function deleteStudentFirestoreData(uid) {
  if (!db || !uid) {
    throw new Error("Thiếu kết nối Firestore hoặc uid người dùng.");
  }

  for (const subName of ACCOUNT_DATA_SUBCOLLECTIONS) {
    const snap = await getDocs(collection(db, "users", uid, subName));
    const refs = [];
    snap.forEach(function (docSnap) {
      refs.push(docSnap.ref);
    });
    await deleteDocRefsInBatches(refs);
  }

  await deleteDocRefsInBatches([doc(db, "users", uid)]);
}

/**
 * Xóa sạch localStorage/sessionStorage liên quan của trang (tiền tố triethoc_ và triet_hoc_).
 */
export function clearLocalAccountData() {
  [window.localStorage, window.sessionStorage].forEach(function (storage) {
    try {
      const keysToRemove = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && ACCOUNT_LOCAL_KEY_PREFIXES.some(function (prefix) { return key.indexOf(prefix) === 0; })) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(function (key) {
        storage.removeItem(key);
      });
    } catch (err) {
      console.warn("[Account Delete] Không thể dọn Web Storage:", err);
    }
  });
}

async function isSignInStaleForSensitiveAction(user) {
  try {
    const tokenResult = await user.getIdTokenResult();
    const authTimeMs = Date.parse(tokenResult.authTime);
    if (Number.isFinite(authTimeMs)) {
      return Date.now() - authTimeMs > RECENT_SIGN_IN_WINDOW_MS;
    }
  } catch (err) {
    console.warn("[Account Delete] Không đọc được thời điểm đăng nhập:", err);
  }
  return false;
}

function describeAccountDeleteError(error, dataAlreadyWiped) {
  const code = error && error.code ? String(error.code) : "";
  const tail = dataAlreadyWiped
    ? " Dữ liệu học tập trên đám mây đã được xóa nhưng tài khoản chưa; hãy bấm Xóa tài khoản lần nữa để hoàn tất."
    : " Tài khoản và dữ liệu của bạn chưa bị xóa.";

  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Bạn đã đóng cửa sổ xác thực Google." + tail;
  }
  if (code === "auth/popup-blocked") {
    return "Trình duyệt đang chặn cửa sổ xác thực Google. Hãy cho phép pop-up cho trang này." + tail;
  }
  if (code === "auth/user-mismatch") {
    return "Bạn đã chọn tài khoản Google khác với tài khoản đang đăng nhập." + tail;
  }
  if (code === "auth/network-request-failed") {
    return "Mất kết nối mạng khi xóa tài khoản." + tail;
  }
  if (code === "permission-denied" || code === "firestore/permission-denied") {
    return "Firestore từ chối quyền xóa dữ liệu (kiểm tra firestore.rules đã được triển khai)." + tail;
  }
  return "Không thể xóa tài khoản" + (error && error.message ? " (" + error.message + ")." : ".") + tail;
}

/**
 * 2B. Xóa vĩnh viễn tài khoản đang đăng nhập:
 *   1. Xóa dữ liệu Firestore users/{uid}/** và users/{uid}.
 *   2. deleteUser(auth.currentUser); nếu gặp auth/requires-recent-login thì
 *      reauthenticateWithPopup(auth.currentUser, googleProvider) rồi xóa lại.
 *   3. Dọn localStorage/sessionStorage và chuyển về ./index.html.
 * Nếu phiên đăng nhập đã cũ, xác thực lại bằng Google NGAY ĐẦU (còn nằm trong thao tác bấm chuột
 * nên không bị chặn pop-up) để tránh trường hợp đã xóa dữ liệu mà không xóa được tài khoản.
 * @returns {Promise<{ok: boolean, code?: string, message?: string}>}
 */
export async function deleteStudentAccount() {
  const user = auth ? auth.currentUser : null;
  if (!auth || !user) {
    return { ok: false, code: "auth/no-current-user", message: "Không tìm thấy phiên đăng nhập hiện tại. Hãy đăng nhập lại." };
  }

  const uid = user.uid;
  let dataAlreadyWiped = false;

  try {
    cleanupActiveCommunityListener();
    if (await isSignInStaleForSensitiveAction(user)) {
      await reauthenticateWithPopup(auth.currentUser, googleProvider);
    }

    await deleteStudentFirestoreData(uid);
    dataAlreadyWiped = true;

    try {
      await deleteUser(auth.currentUser);
    } catch (deleteErr) {
      if (deleteErr && deleteErr.code === "auth/requires-recent-login") {
        await reauthenticateWithPopup(auth.currentUser, googleProvider);
        await deleteStudentFirestoreData(uid);
        await deleteUser(auth.currentUser);
      } else {
        throw deleteErr;
      }
    }
  } catch (error) {
    console.error("[Account Delete Error] Lỗi khi xóa tài khoản:", error);
    return {
      ok: false,
      code: error && error.code ? String(error.code) : "unknown",
      message: describeAccountDeleteError(error, dataAlreadyWiped)
    };
  }

  currentAuthenticatedUser = null;
  clearLocalAccountData();
  window.location.replace("./index.html");
  return { ok: true };
}

/**
 * 3. Auth Guard dành riêng cho dashboard.html:
 *    - Nếu chưa đăng nhập (!user) -> tự động chuyển hướng về ./index.html.
 *    - Nếu đã đăng nhập -> đồng bộ hồ sơ thật và tải dữ liệu tiến độ từ Firestore song song.
 * @param {Function} onUserChangedCallback - Hàm callback nhận (user, progressMap)
 * @returns {Function|null} Hàm unsubscribe của onAuthStateChanged
 */
export function initAuthStateObserver(onUserChangedCallback) {
  if (!auth) {
    window.location.href = "./index.html";
    return null;
  }

  return onAuthStateChanged(auth, async function (user) {
    if (!user) {
      currentAuthenticatedUser = null;
      window.location.href = "./index.html";
      return;
    }

    currentAuthenticatedUser = user;
    const [, progressMap] = await Promise.all([
      syncUserProfileToFirestore(user),
      fetchStudentProgress(user.uid)
    ]);

    if (typeof onUserChangedCallback === "function") {
      onUserChangedCallback(user, progressMap);
    }
  });
}

/**
 * 4. Tải toàn bộ tiến độ học tập của sinh viên từ Cloud Firestore:
 *    Collection: users/{uid}/progress
 * @param {string} uid - Firebase user.uid
 * @returns {Promise<Object>} Map dạng { [chapterId]: progressDocData }
 */
export async function fetchStudentProgress(uid) {
  if (!uid || !db) {
    return {};
  }

  try {
    const progressCollectionRef = collection(db, "users", uid, "progress");
    const querySnapshot = await getDocs(progressCollectionRef);

    const progressMap = {};
    querySnapshot.forEach(function (docSnap) {
      if (docSnap.id !== "flashcards_state") {
        progressMap[docSnap.id] = docSnap.data();
      }
    });

    return progressMap;
  } catch (error) {
    console.error("[Firestore Read Error] Lỗi khi tải tiến độ tự học:", error);
    return {};
  }
}

/**
 * 5A. Lưu điểm trắc nghiệm theo chương lên Cloud Firestore:
 *     Document: users/{uid}/progress/{chapterId}
 *     - Không cộng dồn attempts ảo trên từng câu đơn lẻ khi truyền incrementAttempt: false.
 *     - Không ghi đè các trường điểm Tự luận AI (lastEssayScore, highestEssayScore).
 *     - Mặc định lưu ngầm (silentToast: true) khi chấm từng câu lẻ để không bắn Toast gây nhiễu.
 * @param {string} uid - Firebase user.uid
 * @param {string} chapterId - Mã chương ("chuong_1", "chuong_2", "chuong_3")
 * @param {Object} quizResult - { correctCount, totalQuestions, chapterTitle, incrementAttempt?, showToast? }
 * @returns {Promise<Object|null>} Dữ liệu đã lưu hoặc null nếu lỗi
 */
export async function saveQuizProgressToFirestore(uid, chapterId, quizResult) {
  if (!uid || !chapterId || !db) {
    return null;
  }

  try {
    const safeResult = quizResult || {};
    const correctCount = Math.max(0, Number(safeResult.correctCount) || 0);
    const totalQuestions = Math.max(1, Number(safeResult.totalQuestions) || 1);
    const clampedCorrect = Math.min(correctCount, totalQuestions);
    const scoreOutOf10 = Math.round((clampedCorrect / totalQuestions) * 100) / 10;
    const accuracyPercent = Math.min(100, Math.round((clampedCorrect / totalQuestions) * 100));
    const shouldIncrementAttempt =
      typeof safeResult.incrementAttempt === "boolean" ? safeResult.incrementAttempt : true;
    const shouldShowToast = Boolean(safeResult.showToast);

    const progressDocRef = doc(db, "users", uid, "progress", chapterId);
    const existingSnap = await getDoc(progressDocRef);

    let oldData = {};
    let previousHighest = scoreOutOf10;
    let previousAttempts = 0;
    let existingCompletedLessons = [];
    let wasAlreadyPassed = false;

    if (existingSnap.exists()) {
      oldData = existingSnap.data() || {};
      previousHighest = Math.max(Number(oldData.highestScore) || 0, scoreOutOf10);
      previousAttempts = Number(oldData.attempts) || 0;
      wasAlreadyPassed = Boolean(oldData.isPassed) || previousHighest >= 5;
      if (Array.isArray(oldData.completedLessons)) {
        existingCompletedLessons = oldData.completedLessons;
      }
    }

    const nextAttempts = shouldIncrementAttempt
      ? previousAttempts + 1
      : Math.max(1, previousAttempts);

    const payloadToSave = {
      uid: uid,
      chapterId: chapterId,
      chapterTitle: safeResult.chapterTitle || oldData.chapterTitle || chapterId,
      lastScore: scoreOutOf10,
      highestScore: previousHighest,
      correctCount: clampedCorrect,
      totalQuestions: totalQuestions,
      accuracyPercent: accuracyPercent,
      attempts: nextAttempts,
      completedLessons: existingCompletedLessons,
      isPassed: wasAlreadyPassed || accuracyPercent >= 50,
      updatedAt: serverTimestamp(),
      updatedAtClientISO: new Date().toISOString()
    };

    await setDoc(progressDocRef, payloadToSave, { merge: true });

    if (shouldShowToast) {
      showFriendlyBanner(
        "✓ Đã đồng bộ điểm trắc nghiệm " + scoreOutOf10.toFixed(1) + "/10 lên đám mây!",
        "success"
      );
    }

    return Object.assign({}, oldData, payloadToSave);
  } catch (error) {
    console.error("[Firestore Write Error] Lỗi khi lưu điểm trắc nghiệm lên Firestore:", error);
    showFriendlyBanner(
      "Không thể đồng bộ điểm lên Firestore: " + (error && error.message ? error.message : "Lỗi kết nối."),
      "warning"
    );
    return null;
  }
}

/**
 * 5B. Lưu riêng điểm Tự luận AI theo chương lên Cloud Firestore:
 *     Document: users/{uid}/progress/{chapterId}
 *     - Tách riêng lastEssayScore, highestEssayScore, essayAttempts khỏi điểm trắc nghiệm.
 * @param {string} uid - Firebase user.uid
 * @param {string} chapterId - Mã chương ("chuong_1", "chuong_2", "chuong_3")
 * @param {Object} essayResult - { score10, chapterTitle }
 * @returns {Promise<Object|null>} Dữ liệu đã hợp nhất hoặc null nếu lỗi
 */
export async function saveEssayProgressToFirestore(uid, chapterId, essayResult) {
  if (!uid || !chapterId || !db) {
    return null;
  }

  try {
    const safeEssay = essayResult || {};
    const rawScore = Number(safeEssay.score10) || 0;
    const essayScore10 = Math.round(Math.min(10, Math.max(0, rawScore)) * 10) / 10;

    const progressDocRef = doc(db, "users", uid, "progress", chapterId);
    const existingSnap = await getDoc(progressDocRef);

    let oldData = {};
    let previousHighestEssay = essayScore10;
    let previousEssayAttempts = 0;

    if (existingSnap.exists()) {
      oldData = existingSnap.data() || {};
      previousHighestEssay = Math.max(Number(oldData.highestEssayScore) || 0, essayScore10);
      previousEssayAttempts = Number(oldData.essayAttempts) || 0;
    }

    const payloadToSave = {
      uid: uid,
      chapterId: chapterId,
      chapterTitle: safeEssay.chapterTitle || oldData.chapterTitle || chapterId,
      lastEssayScore: essayScore10,
      highestEssayScore: previousHighestEssay,
      essayAttempts: previousEssayAttempts + 1,
      updatedAt: serverTimestamp(),
      updatedAtClientISO: new Date().toISOString()
    };

    await setDoc(progressDocRef, payloadToSave, { merge: true });
    showFriendlyBanner(
      "✓ Đã đồng bộ điểm Tự luận " + essayScore10.toFixed(1) + "/10 lên đám mây!",
      "success"
    );

    return Object.assign({}, oldData, payloadToSave);
  } catch (error) {
    console.error("[Firestore Write Error] Lỗi khi lưu điểm tự luận lên Firestore:", error);
    showFriendlyBanner(
      "Không thể đồng bộ điểm tự luận lên Firestore: " + (error && error.message ? error.message : "Lỗi kết nối."),
      "warning"
    );
    return null;
  }
}

/**
 * 6. Lưu danh sách các chuyên đề đã hoàn thành của một chương lên Cloud Firestore:
 *    Document: users/{uid}/progress/{chapterId}
 * @param {string} uid - Firebase user.uid
 * @param {string} chapterId - Mã chương ("chuong_1", "chuong_2", "chuong_3")
 * @param {string} chapterTitle - Tên hiển thị của chương
 * @param {string[]} completedLessonIds - Mảng ID các chuyên đề đã hoàn thành trong chương
 * @returns {Promise<boolean>} true nếu lưu thành công, false nếu có lỗi
 */
export async function saveCompletedLessonsToFirestore(uid, chapterId, chapterTitle, completedLessonIds) {
  if (!uid || !chapterId || !db) {
    return false;
  }

  try {
    const cleanIds = Array.isArray(completedLessonIds)
      ? Array.from(new Set(completedLessonIds.filter(Boolean)))
      : [];

    const progressDocRef = doc(db, "users", uid, "progress", chapterId);
    await setDoc(
      progressDocRef,
      {
        uid: uid,
        chapterId: chapterId,
        chapterTitle: chapterTitle || chapterId,
        completedLessons: cleanIds,
        updatedAt: serverTimestamp(),
        updatedAtClientISO: new Date().toISOString()
      },
      { merge: true }
    );

    return true;
  } catch (error) {
    console.error("[Firestore Write Error] Lỗi khi lưu trạng thái chuyên đề:", error);
    showFriendlyBanner(
      "Không thể lưu trạng thái hoàn thành lên Firestore: " + (error && error.message ? error.message : "Lỗi kết nối."),
      "warning"
    );
    return false;
  }
}

/**
 * 7. Trả về đối tượng người dùng Google hiện đang đăng nhập
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return currentAuthenticatedUser || (auth ? auth.currentUser : null);
}

/**
 * 8. Trả về Firebase ID Token hợp lệ của người dùng hiện tại để xác thực với /api/ai
 * @param {boolean} [forceRefresh=false]
 * @returns {Promise<string|null>}
 */
export async function getFreshFirebaseIdToken(forceRefresh = false) {
  const user = getCurrentUser();
  if (!user || typeof user.getIdToken !== "function") {
    return null;
  }
  try {
    return await user.getIdToken(Boolean(forceRefresh));
  } catch (err) {
    console.error("[Auth Error] Không thể lấy Firebase ID Token:", err);
    return null;
  }
}

/**
 * 9. Đọc hồ sơ người dùng (bao gồm chuyên ngành học major) từ users/{uid}
 * @param {string} uid
 * @returns {Promise<Object>}
 */
export async function fetchStudentProfile(uid) {
  if (!uid || !db) return {};
  try {
    const ref = doc(db, "users", uid);
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() || {}) : {};
  } catch (err) {
    console.error("[Firestore Read Error] Không thể tải hồ sơ người dùng:", err);
    return {};
  }
}

/**
 * 10. Lưu chuyên ngành học của sinh viên lên Firestore: users/{uid}
 * @param {string} uid
 * @param {string} major
 * @returns {Promise<boolean>}
 */
export async function saveStudentMajorToFirestore(uid, major) {
  if (!uid || !db) return false;
  try {
    const cleanMajor = String(major || "Chung (Tất cả ngành)").trim().slice(0, 120);
    const ref = doc(db, "users", uid);
    await setDoc(
      ref,
      {
        uid: uid,
        major: cleanMajor,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.error("[Firestore Write Error] Không thể lưu chuyên ngành lên Firestore:", err);
    return false;
  }
}

/**
 * 11. Tải lịch sử hội thoại Trợ giảng AI theo chuyên đề: users/{uid}/ai_chats/{lessonId}
 * @param {string} uid
 * @param {string} lessonId
 * @returns {Promise<{ messages: Array, updatedAtClientISO: string }|null>}
 */
export async function loadAiChatHistoryFromFirestore(uid, lessonId) {
  if (!uid || !lessonId || !db) return null;
  try {
    const ref = doc(db, "users", uid, "ai_chats", lessonId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() || {};
    const messages = Array.isArray(data.messages) ? data.messages : [];
    return {
      messages: messages,
      updatedAtClientISO: String(data.updatedAtClientISO || "")
    };
  } catch (err) {
    console.error("[Firestore Read Error] Không thể tải lịch sử chat AI:", err);
    return null;
  }
}

/**
 * 12. Đồng bộ lịch sử hội thoại Trợ giảng AI theo chuyên đề: users/{uid}/ai_chats/{lessonId}
 * @param {string} uid
 * @param {string} lessonId
 * @param {Array} messages
 * @returns {Promise<boolean>}
 */
export async function saveAiChatHistoryToFirestore(uid, lessonId, messages) {
  if (!uid || !lessonId || !db) return false;
  try {
    const safeList = (Array.isArray(messages) ? messages : [])
      .filter(function (m) {
        return m && (m.role === "user" || m.role === "model") && typeof m.text === "string" && m.text.trim();
      })
      .slice(-30)
      .map(function (m) {
        return {
          role: m.role === "model" ? "model" : "user",
          text: String(m.text).trim().slice(0, 2400)
        };
      });

    const ref = doc(db, "users", uid, "ai_chats", lessonId);
    await setDoc(
      ref,
      {
        uid: uid,
        lessonId: lessonId,
        messages: safeList,
        updatedAtClientISO: new Date().toISOString(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.error("[Firestore Write Error] Không thể lưu lịch sử chat AI:", err);
    return false;
  }
}

/**
 * Chuẩn hóa kết quả bài test chẩn đoán đầu vào 45 câu để lưu gọn trong Firestore & localStorage
 * @param {Object} raw
 * @returns {Object|null}
 */
function sanitizeDiagnosticResultPayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  const totalQuestions = Math.max(1, Math.min(60, Number(raw.totalQuestions) || 45));
  const totalCorrect = Math.max(0, Math.min(totalQuestions, Number(raw.totalCorrect) || 0));
  const rawScore = Number(raw.score10);
  const score10 = Number.isFinite(rawScore)
    ? Math.round(Math.max(0, Math.min(10, rawScore)) * 10) / 10
    : Math.round((totalCorrect / totalQuestions) * 100) / 10;

  const allowedLevels = ["ch1", "ch2", "all"];
  const recommendedLevel = allowedLevels.includes(raw.recommendedLevel) ? raw.recommendedLevel : "ch1";

  const cleanStrArr = function (arr, limit) {
    return (Array.isArray(arr) ? arr : [])
      .map(function (item) { return String(item || "").trim().slice(0, 420); })
      .filter(Boolean)
      .slice(0, limit);
  };

  return {
    score10: score10,
    totalCorrect: totalCorrect,
    totalQuestions: totalQuestions,
    ch1Correct: Math.max(0, Math.min(15, Number(raw.ch1Correct) || 0)),
    ch2Correct: Math.max(0, Math.min(15, Number(raw.ch2Correct) || 0)),
    ch3Correct: Math.max(0, Math.min(15, Number(raw.ch3Correct) || 0)),
    recommendedLevel: recommendedLevel,
    elapsedSec: Math.max(0, Math.min(3600, Number(raw.elapsedSec) || 0)),
    rankTitle: String(raw.rankTitle || "").trim().slice(0, 140),
    overallEvaluation: String(raw.overallEvaluation || "").trim().slice(0, 1200),
    masteredStrengths: cleanStrArr(raw.masteredStrengths, 4),
    errorGapsAnalysis: cleanStrArr(raw.errorGapsAnalysis, 5),
    actionableRoadmap: cleanStrArr(raw.actionableRoadmap, 3),
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt.slice(0, 60) : ""
  };
}

/**
 * Chuẩn hóa cấu trúc dữ liệu tiến độ mở khóa lộ trình 3 Chương
 * @param {Object} raw
 * @returns {{ initialized: boolean, startingLevel: "ch1"|"ch2"|"all", unlockedMaxChapter: number, bypassedChapters: string[], updatedAt: string, diagnosticResult: Object|null }}
 */
function normalizeProgressionPayload(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const allowedLevels = ["ch1", "ch2", "all"];
  const startingLevel = allowedLevels.includes(src.startingLevel) ? src.startingLevel : "ch1";
  const parsedMax = parseInt(src.unlockedMaxChapter, 10);
  const unlockedMaxChapter = Number.isFinite(parsedMax)
    ? Math.min(3, Math.max(1, parsedMax))
    : (startingLevel === "all" ? 3 : (startingLevel === "ch2" ? 2 : 1));
  const rawBypassed = Array.isArray(src.bypassedChapters) ? src.bypassedChapters : [];
  const bypassedChapters = Array.from(
    new Set(
      rawBypassed.filter(function (ch) {
        return ch === "chuong_2" || ch === "chuong_3";
      })
    )
  );

  let updatedAtStr = "";
  if (src.updatedAt && typeof src.updatedAt.toDate === "function") {
    try {
      updatedAtStr = src.updatedAt.toDate().toISOString();
    } catch (e) {
      updatedAtStr = "";
    }
  } else if (typeof src.updatedAt === "string") {
    updatedAtStr = src.updatedAt;
  }

  return {
    initialized: Boolean(src.initialized),
    startingLevel: startingLevel,
    unlockedMaxChapter: unlockedMaxChapter,
    bypassedChapters: bypassedChapters,
    updatedAt: updatedAtStr,
    diagnosticResult: sanitizeDiagnosticResultPayload(src.diagnosticResult)
  };
}

/**
 * 13. Tải trạng thái xuất phát điểm & mở khóa lộ trình từ Cloud Firestore:
 *     users/{uid}/learning_data/progression
 * @param {string} uid
 * @returns {Promise<{ initialized: boolean, startingLevel: string, unlockedMaxChapter: number, bypassedChapters: string[], updatedAt: string, diagnosticResult: Object|null }|null>}
 */
export async function loadProgressionStateFromFirestore(uid) {
  if (!uid || !db) return null;
  try {
    const ref = doc(db, "users", uid, "learning_data", "progression");
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return normalizeProgressionPayload(snap.data());
  } catch (err) {
    console.error("[Firestore Read Error] Không thể tải trạng thái mở khóa lộ trình:", err);
    return null;
  }
}

/**
 * 14. Lưu trạng thái xuất phát điểm & mở khóa lộ trình lên Cloud Firestore:
 *     users/{uid}/learning_data/progression
 * @param {string} uid
 * @param {Object} progressionData
 * @returns {Promise<boolean>}
 */
export async function saveProgressionStateToFirestore(uid, progressionData) {
  if (!uid || !db) return false;
  try {
    const normalized = normalizeProgressionPayload(progressionData);
    const safeUpdatedAt = normalized.updatedAt || new Date().toISOString();
    const ref = doc(db, "users", uid, "learning_data", "progression");
    const payload = {
      uid: uid,
      initialized: normalized.initialized,
      startingLevel: normalized.startingLevel,
      unlockedMaxChapter: normalized.unlockedMaxChapter,
      bypassedChapters: normalized.bypassedChapters,
      updatedAt: safeUpdatedAt,
      updatedAtServer: serverTimestamp()
    };
    if (normalized.diagnosticResult) {
      payload.diagnosticResult = normalized.diagnosticResult;
    }
    await setDoc(ref, payload, { merge: true });
    return true;
  } catch (err) {
    console.error("[Firestore Write Error] Không thể lưu trạng thái mở khóa lộ trình:", err);
    return false;
  }
}

/* ============================================================================
   15. PHÒNG CHAT CỘNG ĐỒNG REALTIME GIỮA SINH VIÊN (community_messages)
   - Tối ưu quota Firebase Spark: luôn giới hạn limit(40) theo createdAt desc,
     đảm bảo tại mọi thời điểm chỉ có tối đa 1 onSnapshot đang hoạt động.
   ============================================================================ */
const COMMUNITY_MESSAGES_COLLECTION = "community_messages";
const COMMUNITY_MESSAGES_QUERY_LIMIT = 40;
const COMMUNITY_MESSAGE_MAX_LEN = 400;

let activeCommunityUnsubscribe = null;

function cleanupActiveCommunityListener() {
  if (typeof activeCommunityUnsubscribe === "function") {
    const prevUnsub = activeCommunityUnsubscribe;
    activeCommunityUnsubscribe = null;
    try {
      prevUnsub();
    } catch (e) {
      console.warn("[Community Chat] Lỗi khi đóng listener cũ:", e);
    }
  }
}

/**
 * Mở kết nối realtime tới 40 tin nhắn gần nhất trong community_messages.
 * Nếu đang có listener cũ thì tự động hủy trước khi đăng ký mới để tránh trùng lặp.
 * @param {(messages: Array) => void} onUpdate - Nhận mảng tin nhắn đã sắp xếp tăng dần theo thời gian (cũ -> mới)
 * @param {(error: Error) => void} [onError] - Callback xử lý lỗi
 * @returns {Function} Hàm unsubscribe() để ngắt kết nối ngay khi đóng tab/popup
 */
export function subscribeCommunityMessages(onUpdate, onError) {
  cleanupActiveCommunityListener();

  const user = getCurrentUser();
  if (!db || !user || !user.uid) {
    if (typeof onError === "function") {
      onError(new Error("Phiên đăng nhập chưa sẵn sàng để kết nối phòng Cộng đồng."));
    }
    return function () {};
  }

  const messagesQuery = query(
    collection(db, COMMUNITY_MESSAGES_COLLECTION),
    orderBy("createdAt", "desc"),
    limit(COMMUNITY_MESSAGES_QUERY_LIMIT)
  );

  const rawUnsub = onSnapshot(
    messagesQuery,
    function (snapshot) {
      const items = [];
      snapshot.forEach(function (docSnap) {
        const d = docSnap.data() || {};
        let createdAtMs = 0;
        if (d.createdAt && typeof d.createdAt.toMillis === "function") {
          createdAtMs = d.createdAt.toMillis();
        } else if (d.createdAt && typeof d.createdAt.seconds === "number") {
          createdAtMs = d.createdAt.seconds * 1000;
        } else {
          createdAtMs = Date.now();
        }

        let cleanReply = null;
        if (d.replyTo && typeof d.replyTo === "object") {
          const rId = String(d.replyTo.id || "").trim().slice(0, 120);
          const rAuthor = String(d.replyTo.authorName || "").trim().slice(0, 80);
          const rText = String(d.replyTo.text || "").trim().slice(0, 200);
          if (rId && rAuthor) {
            cleanReply = {
              id: rId,
              authorName: rAuthor,
              text: rText
            };
          }
        }

        const rawName = String(d.authorName || "").trim().slice(0, 80);
        items.push({
          id: docSnap.id,
          uid: String(d.uid || ""),
          authorName: rawName || "Sinh viên",
          major: String(d.major || "").trim().slice(0, 120),
          text: String(d.text || "").slice(0, COMMUNITY_MESSAGE_MAX_LEN),
          replyTo: cleanReply,
          createdAtMs: createdAtMs,
          isPending: Boolean(docSnap.metadata && docSnap.metadata.hasPendingWrites)
        });
      });

      // Query lấy 40 tin mới nhất theo createdAt desc -> đảo ngược để hiển thị cũ ở trên, mới ở dưới
      items.reverse();
      if (typeof onUpdate === "function") {
        onUpdate(items);
      }
    },
    function (err) {
      console.error("[Community Chat Snapshot Error]", err);
      if (typeof onError === "function") {
        onError(err);
      }
    }
  );

  let isClosed = false;
  const safeUnsubscribe = function () {
    if (isClosed) return;
    isClosed = true;
    if (activeCommunityUnsubscribe === safeUnsubscribe) {
      activeCommunityUnsubscribe = null;
    }
    try {
      rawUnsub();
    } catch (e) {
      console.warn("[Community Chat] Lỗi khi hủy đăng ký onSnapshot:", e);
    }
  };

  activeCommunityUnsubscribe = safeUnsubscribe;
  return safeUnsubscribe;
}

/**
 * Gửi một tin nhắn mới lên phòng chat Cộng đồng (khớp chặt chẽ với firestore.rules).
 * @param {{ text: string, major?: string, replyTo?: { id: string, authorName: string, text: string } | null }} params
 * @returns {Promise<{ id: string }>}
 */
export async function sendCommunityMessage(params) {
  const user = getCurrentUser();
  if (!db || !user || !user.uid) {
    throw new Error("Bạn cần đăng nhập để gửi tin nhắn vào Cộng đồng.");
  }

  const opts = params || {};
  const cleanText = String(opts.text == null ? "" : opts.text)
    .replace(/\r\n/g, "\n")
    .trim();

  if (!cleanText) {
    throw new Error("Nội dung tin nhắn không được để trống.");
  }
  if (cleanText.length > COMMUNITY_MESSAGE_MAX_LEN) {
    throw new Error("Tin nhắn không được vượt quá " + COMMUNITY_MESSAGE_MAX_LEN + " ký tự.");
  }

  const fallbackEmailPrefix = user.email ? String(user.email).split("@")[0] : "";
  const authorName = (String(user.displayName || fallbackEmailPrefix || "Sinh viên").trim() || "Sinh viên").slice(0, 80);

  const rawMajor = String(opts.major || "").trim();
  const cleanMajor = (rawMajor && rawMajor !== "Chung (Tất cả ngành)")
    ? rawMajor.slice(0, 120)
    : "";

  let cleanReplyTo = null;
  if (opts.replyTo && typeof opts.replyTo === "object" && opts.replyTo.id) {
    const rId = String(opts.replyTo.id || "").trim().slice(0, 120);
    const rAuthor = (String(opts.replyTo.authorName || "Sinh viên").trim() || "Sinh viên").slice(0, 80);
    const rText = String(opts.replyTo.text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    if (rId) {
      cleanReplyTo = {
        id: rId,
        authorName: rAuthor,
        text: rText
      };
    }
  }

  const docRef = await addDoc(collection(db, COMMUNITY_MESSAGES_COLLECTION), {
    uid: user.uid,
    authorName: authorName,
    major: cleanMajor,
    text: cleanText,
    replyTo: cleanReplyTo,
    createdAt: serverTimestamp()
  });

  return { id: docRef.id };
}

/**
 * Xóa một tin nhắn Cộng đồng do chính người dùng hiện tại gửi.
 * @param {string} messageId
 * @returns {Promise<boolean>}
 */
export async function deleteCommunityMessage(messageId) {
  const user = getCurrentUser();
  if (!db || !user || !user.uid) {
    throw new Error("Bạn cần đăng nhập để xóa tin nhắn.");
  }
  const cleanId = String(messageId || "").trim();
  if (!cleanId) {
    throw new Error("Không tìm thấy mã tin nhắn cần xóa.");
  }
  await deleteDoc(doc(db, COMMUNITY_MESSAGES_COLLECTION, cleanId));
  return true;
}
