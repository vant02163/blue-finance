import { createClient } from "@supabase/supabase-js";

/**
 * Xác thực người dùng từ Access Token của Supabase.
 * Cho phép phiên AAL1 và AAL2.
 * Quyền truy cập dữ liệu vẫn được kiểm tra riêng
 * trong familyAccess.js.
 */
export async function getAuthenticatedUser(req) {
  const authorization = req.headers.authorization;

  // 1. Kiểm tra Authorization header
  if (
    !authorization ||
    !authorization.startsWith("Bearer ")
  ) {
    const error = new Error("Bạn chưa đăng nhập.");
    error.status = 401;
    throw error;
  }

  const accessToken = authorization.slice(7).trim();

  if (!accessToken) {
    const error = new Error("Access token không hợp lệ.");
    error.status = 401;
    throw error;
  }

  // 2. Lấy cấu hình Supabase từ biến môi trường
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    const error = new Error(
      "Supabase backend chưa được cấu hình."
    );
    error.status = 500;
    throw error;
  }

  // 3. Tạo Supabase client phía server
  const supabase = createClient(
    supabaseUrl,
    supabaseKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );

  // 4. Yêu cầu Supabase xác minh token và người dùng
  const { data, error } = await supabase.auth.getUser(
    accessToken
  );

  if (error || !data?.user) {
    const authError = new Error(
      "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."
    );
    authError.status = 401;
    throw authError;
  }

  // 5. Kiểm tra mức xác thực của access token
  const {
    data: assuranceData,
    error: assuranceError,
  } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(
    accessToken
  );

  if (assuranceError || !assuranceData) {
    console.error(
      "MFA assurance check error:",
      assuranceError?.message
    );

    const authError = new Error(
      "Không thể xác minh trạng thái bảo mật. Vui lòng thử lại."
    );
    authError.status = 503;
    throw authError;
  }

  const currentLevel = assuranceData.currentLevel;

  // 6. Cho phép đăng nhập thông thường (AAL1)
  // và đăng nhập đã xác minh MFA (AAL2).
  // Supabase có thể trả null tương đương AAL1.
  if (
    currentLevel !== null &&
    currentLevel !== "aal1" &&
    currentLevel !== "aal2"
  ) {
    const authError = new Error(
      "Mức xác thực tài khoản không hợp lệ."
    );
    authError.status = 403;
    throw authError;
  }

  // 7. Trả về người dùng đã được Supabase xác minh
  return data.user;
}