'use client'

import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type Props = { children: ReactNode; fallbackLabel?: string }
type State = { hasError: boolean }

/** 헤더 툴 오류가 대시보드 전체를 죽이지 않게 격리 */
export class StaffToolbarErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    console.error('StaffToolbarErrorBoundary:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={() => this.setState({ hasError: false })}
        >
          {this.props.fallbackLabel ?? '도구 다시 시도'}
        </Button>
      )
    }
    return this.props.children
  }
}
