'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { useFormState, type Control, type FieldValues } from 'react-hook-form';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';

interface LinkTarget {
  href: string;
  replace?: boolean;
  scroll?: boolean;
}

interface UnsavedChanges {
  /** Marks a form as holding changes; the returned function clears the mark. */
  hold: (id: string) => () => void;
  /**
   * Runs `leave` now when nothing is unsaved, or once the person confirms. `unloads` says that
   * leaving loads a new document (signing out), so the browser must not ask a second time.
   */
  guard: (leave: () => void, options?: { unloads?: boolean }) => void;
  /** Whether a link must wait: true means the question is on screen and the link must stop. */
  holdLink: (target: LinkTarget) => boolean;
}

/** Outside the shell (the public pages, a component's own unit test) nothing is ever held. */
const NOTHING_HELD: UnsavedChanges = {
  hold: () => () => undefined,
  guard: (leave) => {
    leave();
  },
  holdLink: () => false,
};

const UnsavedChangesContext = createContext<UnsavedChanges>(NOTHING_HELD);

/**
 * Asks before a page with unsaved changes is left (docs/ui-patterns.md, "Unsaved changes"). It
 * covers `NextLink`, the shell's own controls (`guard`), the browser's Back and Forward where the
 * browser has the Navigation API, and closing or reloading the tab, where the browser asks in its
 * own words. A Server Action's redirect after a save is none of these, so a save never asks.
 */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const descriptionId = useId();
  const held = useRef(new Set<string>());
  const unloadAllowed = useRef(false);
  const traverseAllowed = useRef(false);
  const [leave, setLeave] = useState<{ run: () => void } | null>(null);
  // Kept apart from `leave`, so that the dialog's text doesn't change while it closes.
  const [open, setOpen] = useState(false);

  const ask = useCallback((run: () => void) => {
    setLeave({ run });
    setOpen(true);
  }, []);

  const value = useMemo<UnsavedChanges>(
    () => ({
      hold: (id) => {
        const ids = held.current;
        ids.add(id);
        return () => {
          ids.delete(id);
        };
      },
      guard: (run, { unloads = false } = {}) => {
        if (held.current.size === 0) {
          run();
          return;
        }
        ask(() => {
          if (unloads) unloadAllowed.current = true;
          run();
        });
      },
      holdLink: ({ href, replace = false, scroll }) => {
        if (held.current.size === 0) return false;
        ask(() => {
          if (replace) router.replace(href, { scroll });
          else router.push(href, { scroll });
        });
        return true;
      },
    }),
    [ask, router],
  );

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (held.current.size > 0 && !unloadAllowed.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  useEffect(() => {
    // Next has no hook for Back and Forward. An older browser without the Navigation API goes back
    // without asking, as every browser did before.
    if (!('navigation' in window)) return;
    const { navigation } = window;
    const onNavigate = (event: NavigateEvent) => {
      if (event.navigationType !== 'traverse' || !event.cancelable) return;
      // Another document: `beforeunload` asks.
      if (held.current.size === 0 || traverseAllowed.current || !event.destination.sameDocument) {
        return;
      }
      event.preventDefault();
      const { key } = event.destination;
      ask(() => {
        traverseAllowed.current = true;
        const settled = () => {
          traverseAllowed.current = false;
        };
        navigation.traverseTo(key).finished?.then(settled, settled);
      });
    };
    navigation.addEventListener('navigate', onNavigate);
    return () => {
      navigation.removeEventListener('navigate', onNavigate);
    };
  }, [ask]);

  const stay = () => {
    setOpen(false);
  };

  return (
    <UnsavedChangesContext value={value}>
      {children}
      <Dialog
        open={open}
        onClose={stay}
        fullWidth
        maxWidth="xs"
        role="alertdialog"
        aria-describedby={descriptionId}
      >
        <DialogTitle>Leave without saving?</DialogTitle>
        <DialogContent>
          <DialogContentText id={descriptionId}>
            What you entered on this page hasn&apos;t been saved. If you leave, it is lost.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={stay}>
            Stay on this page
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              setOpen(false);
              leave?.run();
            }}
          >
            Leave page
          </Button>
        </DialogActions>
      </Dialog>
    </UnsavedChangesContext>
  );
}

/** For a control that leaves the page without a link: `guard(() => router.push(…))`. */
export function useUnsavedChangesGuard(): UnsavedChanges {
  return useContext(UnsavedChangesContext);
}

/** Holds the page while `unsaved` is true, for an editor that keeps its own state. */
export function useUnsavedChanges(unsaved: boolean): void {
  const { hold } = useContext(UnsavedChangesContext);
  const id = useId();
  useEffect(() => (unsaved ? hold(id) : undefined), [hold, id, unsaved]);
}

/** Holds the page while a React Hook Form differs from the values it started with. */
export function useUnsavedForm<Values extends FieldValues, Context, Output>(
  control: Control<Values, Context, Output>,
): void {
  useUnsavedChanges(useFormState({ control }).isDirty);
}
