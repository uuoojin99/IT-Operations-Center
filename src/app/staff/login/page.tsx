import { redirect } from 'next/navigation';
import { currentStaff } from '@/lib/auth';
import LoginForm from '@/components/staff/LoginForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'IT 담당자 로그인' };

export default async function LoginPage() {
  if (await currentStaff()) redirect('/staff/inbox');
  return <LoginForm />;
}
