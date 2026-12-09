// Android back button: closes the top-most open layer (popup → menu section → menu …), one step per press.
// With nothing open, the root handler runs (App asks "Exit?" / "End lesson?").
import { useEffect, useRef } from 'react'
import { App } from '@capacitor/app'

const stack: Array<{ fn: () => void }> = []
let root = () => {}
export const setRootBack = (fn: () => void) => void (root = fn)

App.addListener('backButton', () => (stack.at(-1)?.fn ?? root)()).catch(() => {}) // web: no-op

/** While `open`, the back button calls `onBack` (latest closure) instead of leaving. */
export function useBack(open: boolean, onBack: () => void) {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => {
    if (!open) return
    const item = { fn: () => ref.current() }
    stack.push(item)
    return () => void stack.splice(stack.indexOf(item), 1)
  }, [open])
}

export const exitApp = () => App.exitApp()
