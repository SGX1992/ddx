import type { Ref } from 'react'

import type { ScreenId } from '../../state.js'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens, UtilitySheet } from '../components/ddx/surfaces'

type PlaceholderScreenProps = {
  heading: string
  headingRef: Ref<HTMLHeadingElement>
  id: ScreenId
  surface: 'event' | 'utility'
}

function PlaceholderScreen({ heading, headingRef, id, surface }: PlaceholderScreenProps) {
  const Surface = surface === 'event' ? EventLens : UtilitySheet

  return (
    <Surface
      aria-hidden="false"
      className="min-h-dvh"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto w-full max-w-md px-5 pb-28 pt-20"
          data-testid="active-layout"
        >
          <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.16em]">DDX Connect</p>
          <h1
            className="text-4xl font-extrabold leading-none tracking-[-0.045em]"
            ref={headingRef}
            tabIndex={-1}
          >
            {heading}
          </h1>
        </div>
      </SafeAreaPage>
    </Surface>
  )
}

export { PlaceholderScreen }
export type { PlaceholderScreenProps }
