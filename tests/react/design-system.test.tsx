import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DdxButton } from '@/components/ddx/ddx-button'
import { DdxField } from '@/components/ddx/ddx-field'
import { DdxWordmark } from '@/components/ddx/ddx-wordmark'
import { IconFrame } from '@/components/ddx/icon-frame'
import { LinkedInIcon } from '@/components/ddx/linkedin-icon'
import { SafeAreaPage } from '@/components/ddx/safe-area-page'
import { StatusPanel } from '@/components/ddx/status-panel'
import { EventLens, UtilitySheet } from '@/components/ddx/surfaces'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Toggle } from '@/components/ui/toggle'

afterEach(cleanup)

function cssHexToken(css: string, token: string) {
  const value = css.match(new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6});`))?.[1]
  if (!value) throw new Error(`Missing hex token ${token}`)
  return value
}

function relativeLuminance(hex: string) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)!
    .map((channel) => Number.parseInt(channel, 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    )

  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function contrastRatio(first: string, second: string) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort(
    (left, right) => right - left,
  )
  return (lighter + 0.05) / (darker + 0.05)
}

describe('DDX component system', () => {
  it('keeps primary actions on the semantic yellow token with a 44px target', () => {
    render(<DdxButton variant="primary">Continue</DdxButton>)

    expect(screen.getByRole('button', { name: 'Continue' })).toHaveClass(
      'bg-primary',
      'text-primary-foreground',
      'min-h-11',
    )
  })

  it('renders the reviewed LinkedIn mark with accessible title and current color', () => {
    render(<LinkedInIcon title="LinkedIn" />)

    const icon = screen.getByTitle('LinkedIn').closest('svg')
    expect(icon).toHaveAttribute('viewBox', '0 0 24 24')
    expect(icon).toHaveAttribute('fill', 'currentColor')
  })

  it('associates DDX field labels with a full-size input target', () => {
    render(<DdxField label="Registration email" name="email" />)

    expect(screen.getByLabelText('Registration email')).toBeVisible()
    expect(screen.getByLabelText('Registration email')).toHaveClass('min-h-11')
  })

  it('owns the three-chevron DDX wordmark', () => {
    const { container } = render(<DdxWordmark />)

    expect(screen.getByLabelText('DDX')).toBeVisible()
    expect(screen.getByText('DDX')).toBeVisible()
    expect(container.querySelectorAll('svg path')).toHaveLength(3)
  })

  it('keeps utility and event content on their distinct surfaces', () => {
    render(
      <>
        <EventLens data-testid="event">Event content</EventLens>
        <UtilitySheet data-testid="utility">Utility content</UtilitySheet>
      </>,
    )

    expect(screen.getByTestId('event')).toHaveClass('bg-night', 'text-white')
    expect(screen.getByTestId('utility')).toHaveClass('bg-background', 'text-foreground')
  })

  it('fixes icon frames and page insets to the shared contracts', () => {
    render(
      <SafeAreaPage data-testid="page">
        <IconFrame data-testid="frame">
          <LinkedInIcon />
        </IconFrame>
      </SafeAreaPage>,
    )

    expect(screen.getByTestId('page')).toHaveClass('safe-area-page')
    expect(screen.getByTestId('frame')).toHaveClass('size-11', '[&_svg]:size-5')
  })

  it('maps error status copy to the destructive alert behavior', () => {
    render(
      <StatusPanel variant="error" title="Could not save">
        Check your connection and try again.
      </StatusPanel>,
    )

    expect(screen.getByRole('alert')).toHaveClass('text-destructive')
    expect(screen.getByText('Could not save')).toBeVisible()
    expect(screen.getByText('Check your connection and try again.')).toBeVisible()
  })

  it('keeps fixed DDX visual contracts authoritative over layout customization', () => {
    render(
      <>
        <DdxButton className="min-h-6 bg-night" variant="primary">
          Continue
        </DdxButton>
        <DdxField className="min-h-6 bg-night" label="Email" name="locked-email" />
        <EventLens className="bg-primary text-primary-foreground" data-testid="locked-event" />
        <UtilitySheet className="bg-night text-white" data-testid="locked-utility" />
        <IconFrame className="size-6" data-testid="locked-frame">
          <LinkedInIcon />
        </IconFrame>
      </>,
    )

    expect(screen.getByRole('button', { name: 'Continue' })).toHaveClass(
      'min-h-11',
      'bg-primary',
    )
    expect(screen.getByLabelText('Email')).toHaveClass('min-h-11', 'bg-card')
    expect(screen.getByTestId('locked-event')).toHaveClass('bg-night', 'text-white')
    expect(screen.getByTestId('locked-utility')).toHaveClass('bg-background', 'text-foreground')
    expect(screen.getByTestId('locked-frame')).toHaveClass('size-11')
  })

  it('keeps the exported Button link variant readable on warm paper', () => {
    render(<Button variant="link">Read details</Button>)

    expect(screen.getByRole('button', { name: 'Read details' })).toHaveClass('text-foreground')
    expect(screen.getByRole('button', { name: 'Read details' })).not.toHaveClass('text-primary')
  })

  it('keeps StatusPanel semantic copy off yellow when caller classes conflict', () => {
    render(
      <>
        <StatusPanel
          className="bg-primary text-primary-foreground"
          data-testid="routine-status"
          title="Saved"
        >
          Your changes are ready.
        </StatusPanel>
        <StatusPanel
          className="bg-primary text-primary-foreground"
          data-testid="error-status"
          title="Could not save"
          variant="error"
        >
          Check your connection.
        </StatusPanel>
      </>,
    )

    expect(screen.getByTestId('routine-status')).toHaveClass('bg-card', 'text-card-foreground')
    expect(screen.getByTestId('error-status')).toHaveClass('bg-card', 'text-destructive')
    for (const panel of [screen.getByTestId('routine-status'), screen.getByTestId('error-status')]) {
      expect(panel).not.toHaveClass('bg-primary', 'text-primary-foreground')
    }
  })

  it('uses polite status semantics for routine copy and alert semantics for errors', () => {
    render(
      <>
        <StatusPanel title="Saved">Your changes are ready.</StatusPanel>
        <StatusPanel title="Could not save" variant="error">
          Check your connection.
        </StatusPanel>
      </>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Your changes are ready.')
    expect(screen.getByRole('alert')).toHaveTextContent('Check your connection.')
  })
})

describe('DDX interactive target boundary', () => {
  const buttonSizes = [
    'default',
    'xs',
    'sm',
    'lg',
    'icon',
    'icon-xs',
    'icon-sm',
    'icon-lg',
  ] as const

  it.each(buttonSizes)('keeps the %s Button size at a 44px target', (size) => {
    render(
      <Button aria-label={`${size} button`} size={size}>
        <svg aria-hidden="true" viewBox="0 0 20 20" />
      </Button>,
    )

    expect(screen.getByRole('button', { name: `${size} button` })).toHaveClass(
      'min-h-11',
      'min-w-11',
    )
  })

  it('keeps compact checkbox and switch visuals inside 44px targets', () => {
    render(
      <>
        <Checkbox aria-label="Select attendee" />
        <Switch aria-label="Default notifications" />
        <Switch aria-label="Compact notifications" size="sm" />
      </>,
    )

    expect(screen.getByRole('checkbox', { name: 'Select attendee' })).toHaveClass('size-11')
    expect(document.querySelector('[data-slot="checkbox-control"]')).toHaveClass('size-5')

    for (const name of ['Default notifications', 'Compact notifications']) {
      expect(screen.getByRole('switch', { name })).toHaveClass('size-11')
    }
    expect(document.querySelectorAll('[data-slot="switch-track"]')).toHaveLength(2)
  })

  it('keeps every Toggle size and Tabs trigger at a 44px target', () => {
    render(
      <>
        <Toggle aria-label="Default toggle" size="default" />
        <Toggle aria-label="Small toggle" size="sm" />
        <Toggle aria-label="Large toggle" size="lg" />
        <Tabs defaultValue="agenda">
          <TabsList>
            <TabsTrigger value="agenda">Agenda</TabsTrigger>
          </TabsList>
        </Tabs>
      </>,
    )

    for (const name of ['Default toggle', 'Small toggle', 'Large toggle']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-11', 'min-w-11')
    }
    expect(screen.getByRole('tab', { name: 'Agenda' })).toHaveClass('min-h-11', 'min-w-11')
  })

  it('keeps exported text-entry primitives at least 44px tall', () => {
    render(
      <>
        <Input aria-label="Search" />
        <Textarea aria-label="Notes" />
      </>,
    )

    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveClass('min-h-11')
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveClass('min-h-16')
  })

  it('keeps exported dialog triggers and closers at a 44px target', () => {
    render(
      <Dialog>
        <DialogTrigger>Open details</DialogTrigger>
        <DialogClose>Dismiss details</DialogClose>
      </Dialog>,
    )

    expect(screen.getByRole('button', { name: 'Open details' })).toHaveClass(
      'min-h-11',
      'min-w-11',
    )
    expect(screen.getByRole('button', { name: 'Dismiss details' })).toHaveClass(
      'min-h-11',
      'min-w-11',
    )
  })

  it('keeps the built-in dialog close control at a 44px target', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Details</DialogTitle>
        </DialogContent>
      </Dialog>,
    )

    expect(screen.getByRole('button', { name: 'Close' })).toHaveClass('size-11')
  })

  it('keeps alert-dialog triggers and actions at a 44px target', () => {
    render(
      <AlertDialog open>
        <AlertDialogTrigger>Open confirmation</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Confirm connection</AlertDialogTitle>
          <AlertDialogDescription>This action saves the connection.</AlertDialogDescription>
          <AlertDialogAction>Save connection</AlertDialogAction>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>,
    )

    expect(screen.getByRole('button', { name: 'Open confirmation', hidden: true })).toHaveClass(
      'min-h-11',
      'min-w-11',
    )
    for (const name of ['Save connection', 'Cancel']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-11', 'min-w-11')
    }
  })
})

describe('DDX semantic theme source', () => {
  const css = readFileSync(resolve('src/react/styles/globals.css'), 'utf8')

  it('defines the approved colors and radius scale exactly', () => {
    expect(css).toContain('--ddx-night: #060606;')
    expect(css).toContain('--ddx-yellow: #FFF200;')
    expect(css).toContain('--ddx-paper: #F3F2ED;')
    expect(css).toContain('--ddx-surface: #FFFEFA;')
    expect(css).toContain('--ddx-ink: #11110F;')
    expect(css).toContain('--ddx-muted: #72726D;')
    expect(css).toContain('--ddx-linkedin: #0A66C2;')
    expect(css).toContain('--radius-sm: 12px;')
    expect(css).toContain('--radius-md: 16px;')
    expect(css).toContain('--radius-lg: 22px;')
  })

  it('maps DDX colors to the semantic Tailwind theme', () => {
    expect(css).toMatch(/@theme inline\s*{[\s\S]*--color-background:\s*var\(--ddx-paper\);/)
    expect(css).toMatch(/@theme inline\s*{[\s\S]*--color-primary:\s*var\(--ddx-yellow\);/)
    expect(css).toMatch(/@theme inline\s*{[\s\S]*--color-night:\s*var\(--ddx-night\);/)
  })

  it('provides safe-area, reduced-motion, and offset focus contracts', () => {
    expect(css).toContain('env(safe-area-inset-top)')
    expect(css).toContain('env(safe-area-inset-right)')
    expect(css).toContain('env(safe-area-inset-bottom)')
    expect(css).toContain('env(safe-area-inset-left)')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:[^;]+;[^}]*outline-offset:[^;]+;/s)
  })

  it('keeps the focus indicator effective across both DDX surface modes', () => {
    const focusRule = css.match(/:focus-visible\s*{([^}]*)}/s)?.[1] ?? ''
    const outlineToken = focusRule.match(/outline:[^;]*var\((--[\w-]+)\)/)?.[1]

    expect(outlineToken).toBeDefined()
    const outlineColor = cssHexToken(css, outlineToken!)
    const paper = cssHexToken(css, '--ddx-paper')
    const surface = cssHexToken(css, '--ddx-surface')
    const night = cssHexToken(css, '--ddx-night')
    const yellow = cssHexToken(css, '--ddx-yellow')

    expect(contrastRatio(outlineColor, paper)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(outlineColor, surface)).toBeGreaterThanOrEqual(3)
    expect(focusRule).toMatch(/outline:[^;]*var\(--ddx-ink\)[^;]*!important/)
    expect(focusRule).toMatch(/box-shadow:[^;]*var\(--ddx-yellow\)[^;]*!important/)
    expect(contrastRatio(yellow, night)).toBeGreaterThanOrEqual(3)
  })
})

describe('DDX primitive dependency boundary', () => {
  it('pins the directly imported Radix Slot package exactly', () => {
    const manifest = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
    const lockfile = JSON.parse(readFileSync(resolve('package-lock.json'), 'utf8'))

    expect(manifest.dependencies['@radix-ui/react-slot']).toBe('1.3.3')
    expect(lockfile.packages[''].dependencies['@radix-ui/react-slot']).toBe('1.3.3')
    expect(lockfile.packages['node_modules/@radix-ui/react-slot'].version).toBe('1.3.3')
  })
})
