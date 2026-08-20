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

afterEach(cleanup)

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
})
