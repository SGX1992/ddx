import * as React from 'react'

import { cn } from '@/lib/utils'

function SafeAreaPage({ className, ...props }: React.ComponentProps<'main'>) {
  return <main className={cn(className, 'safe-area-page min-h-dvh')} {...props} />
}

export { SafeAreaPage }
