import type { MetadataRoute } from 'next'

// ให้ "Add to Home Screen" ได้ — iPhone รับ Web Push เฉพาะเว็บที่ติดตั้งไว้หน้าจอหลัก (iOS 16.4+)
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ตารางเวร INR',
    short_name: 'เวร INR',
    description: 'ตารางเวร ศูนย์รังสีร่วมรักษา (INR)',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0f766e',
  }
}
