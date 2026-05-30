import { useCallback, useState } from 'react'

type TweakValues = Record<string, unknown>

export function useTweaks<T extends TweakValues>(
  defaults: T,
): [T, (keyOrEdits: keyof T | Partial<T>, val?: unknown) => void] {
  const [values, setValues] = useState<T>(defaults)
  const setTweak = useCallback((keyOrEdits: keyof T | Partial<T>, val?: unknown) => {
    const edits =
      typeof keyOrEdits === 'object' && keyOrEdits !== null
        ? (keyOrEdits as Partial<T>)
        : ({ [keyOrEdits]: val } as Partial<T>)

    setValues(prev => ({ ...prev, ...edits }))
    window.parent.postMessage({ type: '__edit_mode_set_keys', edits }, '*')
    window.dispatchEvent(new CustomEvent('tweakchange', { detail: edits }))
  }, [])

  return [values, setTweak]
}
