import { currentStaff } from '@/lib/auth';
import AdminPanel from '@/components/staff/AdminPanel';

export default async function AdminPage() {
  const me = await currentStaff();
  if (me?.role !== 'admin') return <p className="alert error">관리자만 볼 수 있는 화면이에요.</p>;
  return <AdminPanel />;
}
