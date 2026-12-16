import { redirect } from 'next/navigation';
import { currentStaff } from '@/lib/auth';
import StaffShell from '@/components/staff/StaffShell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'IT 업무 센터' };

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const me = await currentStaff();
  if (!me) redirect('/staff/login');
  return <StaffShell me={me}>{children}</StaffShell>;
}
