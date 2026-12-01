'use client'

import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type Props = { children: ReactNode; fallbackLabel?: string }
type State = { hasError: boolean; message: string }

/** 헤더 툴 오류가 대시보드 전체를 죽이지 않게 격리 */
export class StaffToolbarErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message ? String(error.message).slice(0, 80) : '',
    }
  }

  componentDidCatch(error: Error) {
    console.error('StaffToolbarErrorBoundary:', error)
  }

  render() {
    if (this.state.hasError) {
      const label = this.props.fallbackLabel ?? '도구'
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 max-w-[10rem] truncate text-xs"
          title={this.state.message || `${label} 다시 시도`}
          onClick={() => this.setState({ hasError: false, message: '' })}
        >
          {label} 다시 시도
        </Button>
      )
    }
    return this.props.children
  }
}
