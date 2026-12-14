import { permanentRedirect } from 'next/navigation';

export default function AuthRedirectPage() {
    permanentRedirect('/login');
}
