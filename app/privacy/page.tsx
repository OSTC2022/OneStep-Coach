import type { Metadata } from 'next'
import { PrivacyPolicyPage } from '@/components/brand-site/privacy-policy-page'

export const metadata: Metadata = {
  title: {
    absolute: 'Privacy Policy | ONE STEP COACH',
  },
  description:
    'Privacy Policy for OneStep Coach / ONE STEP TRAINING CENTER, including Garmin Connect API data handling.',
  alternates: {
    canonical: '/privacy',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Privacy Policy | ONE STEP COACH',
    description:
      'How One Step Training Center collects, uses, and protects personal and Garmin fitness data.',
    url: '/privacy',
    type: 'website',
  },
}

export default function PrivacyPage() {
  return <PrivacyPolicyPage />
}
