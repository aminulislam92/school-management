// Login, forgot password, change password: nothing for search engines to list (T19.1).
import { NO_INDEX } from "@/server/school/seo-text";

export const metadata = NO_INDEX;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
