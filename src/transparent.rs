//! The core captures the window's style after this module layered it and emits `Event::Detached`
//! synchronously inside `detach`.
//! So `take` runs before the core's detach, and the event sink clears the ledger on `Lost` only.

use std::collections::HashSet;
use std::sync::Mutex;

use as_wallpaper::Event;

#[derive(Debug, Default)]
pub struct Ledger {
    windows: HashSet<isize>,
}

impl Ledger {
    pub fn contains(&self, hwnd: isize) -> bool {
        self.windows.contains(&hwnd)
    }

    pub fn insert(&mut self, hwnd: isize) {
        self.windows.insert(hwnd);
    }

    pub fn take(&mut self, hwnd: isize) -> bool {
        self.windows.remove(&hwnd)
    }

    pub fn on_event(&mut self, event: &Event, alive: impl Fn(isize) -> bool) {
        if let Some(hwnd) = gone_hwnd(event, alive) {
            self.windows.remove(&hwnd);
        }
    }
}

/// `Detached` counts only when the window no longer exists: after an explicit detach it lives on and its
/// record was already taken.
pub fn gone_hwnd(event: &Event, alive: impl Fn(isize) -> bool) -> Option<isize> {
    match event {
        Event::Lost { hwnd, .. } => Some(*hwnd),
        Event::Detached { hwnd } if !alive(*hwnd) => Some(*hwnd),
        _ => None,
    }
}

static LEDGER: Mutex<Option<Ledger>> = Mutex::new(None);

fn with_ledger<R>(f: impl FnOnce(&mut Ledger) -> R) -> R {
    let mut guard = LEDGER.lock().unwrap_or_else(|poison| poison.into_inner());
    f(guard.get_or_insert_with(Ledger::default))
}

const WS_EX_LAYERED: u32 = 0x0008_0000;

pub fn needs_layer(ex_style: u32) -> bool {
    ex_style & WS_EX_LAYERED == 0
}

pub fn without_layer(ex_style: u32) -> u32 {
    ex_style & !WS_EX_LAYERED
}

pub fn layer(hwnd: isize) -> Result<bool, String> {
    if with_ledger(|ledger| ledger.contains(hwnd)) {
        return Ok(false);
    }
    let ex = sys::ex_style(hwnd);
    if !needs_layer(ex) {
        return Ok(false);
    }
    sys::set_ex_style(hwnd, ex | WS_EX_LAYERED);
    if let Err(error) = sys::opaque_alpha(hwnd) {
        sys::set_ex_style(hwnd, ex);
        return Err(error);
    }
    with_ledger(|ledger| ledger.insert(hwnd));
    Ok(true)
}

pub fn take(hwnd: isize) -> bool {
    with_ledger(|ledger| ledger.take(hwnd))
}

pub fn restore(hwnd: isize) {
    with_ledger(|ledger| ledger.insert(hwnd));
}

pub fn clear(hwnd: isize) {
    if sys::is_window(hwnd) {
        sys::set_ex_style(hwnd, without_layer(sys::ex_style(hwnd)));
        sys::redraw_frame(hwnd);
    }
}

pub fn unlayer(hwnd: isize) {
    if take(hwnd) {
        clear(hwnd);
    }
}

pub fn on_event(event: &Event) {
    // IsWindow only reads, so it is safe from the library's threads.
    with_ledger(|ledger| ledger.on_event(event, sys::is_window));
}

#[cfg(windows)]
mod sys {
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, IsWindow, SetLayeredWindowAttributes, SetWindowLongPtrW, SetWindowPos,
        GWL_EXSTYLE, LWA_ALPHA, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER,
    };

    fn hwnd(value: isize) -> HWND {
        HWND(value as *mut core::ffi::c_void)
    }

    pub fn is_window(value: isize) -> bool {
        unsafe { IsWindow(Some(hwnd(value))) }.as_bool()
    }

    pub fn ex_style(value: isize) -> u32 {
        unsafe { GetWindowLongPtrW(hwnd(value), GWL_EXSTYLE) as u32 }
    }

    pub fn set_ex_style(value: isize, ex: u32) {
        unsafe {
            SetWindowLongPtrW(hwnd(value), GWL_EXSTYLE, ex as isize);
        }
    }

    pub fn redraw_frame(value: isize) {
        let flags = SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
        unsafe {
            let _ = SetWindowPos(hwnd(value), None, 0, 0, 0, 0, flags);
        }
    }

    pub fn opaque_alpha(value: isize) -> Result<(), String> {
        unsafe { SetLayeredWindowAttributes(hwnd(value), COLORREF(0), 255, LWA_ALPHA) }
            .map_err(|e| format!("SetLayeredWindowAttributes failed: {e}"))
    }
}

#[cfg(not(windows))]
mod sys {
    pub fn is_window(_value: isize) -> bool {
        false
    }

    pub fn ex_style(_value: isize) -> u32 {
        super::WS_EX_LAYERED
    }

    pub fn set_ex_style(_value: isize, _ex: u32) {}

    pub fn redraw_frame(_value: isize) {}

    pub fn opaque_alpha(_value: isize) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use as_wallpaper::{Cause, Error};

    #[test]
    fn layers_only_windows_that_are_not_layered() {
        assert!(needs_layer(0x0000_0100));
        assert!(!needs_layer(0x0008_0100));
    }

    #[test]
    fn removes_only_the_layered_bit() {
        assert_eq!(without_layer(0x0008_0188), 0x0000_0188);
        assert_eq!(without_layer(0x0000_0188), 0x0000_0188);
    }

    #[test]
    fn detach_takes_the_window_before_the_core_reports_it() {
        let mut ledger = Ledger::default();
        ledger.insert(5);
        let ours = ledger.take(5);
        ledger.on_event(&Event::Detached { hwnd: 5 }, |_| true);
        assert!(ours, "the addon must unlayer a window it layered");
        assert!(!ledger.contains(5));
    }

    #[test]
    fn detached_keeps_a_live_window_for_its_detach() {
        let mut ledger = Ledger::default();
        ledger.insert(5);
        ledger.on_event(&Event::Detached { hwnd: 5 }, |_| true);
        assert!(ledger.take(5));
    }

    #[test]
    fn detached_forgets_a_closed_window() {
        let mut ledger = Ledger::default();
        ledger.insert(5);
        ledger.on_event(&Event::Detached { hwnd: 5 }, |_| false);
        assert!(!ledger.contains(5));
    }

    #[test]
    fn only_a_lost_window_is_forgotten_by_the_sink() {
        let mut ledger = Ledger::default();
        ledger.insert(6);
        ledger.insert(7);
        ledger.on_event(
            &Event::AttachFailed {
                hwnd: 7,
                error: Error::DesktopNotFound,
                dump: String::new(),
            },
            |_| true,
        );
        assert!(
            ledger.contains(7),
            "attach-failed is unlayered on the main thread"
        );
        ledger.on_event(
            &Event::Lost {
                hwnd: 6,
                cause: Cause::ShellRestarted,
            },
            |_| true,
        );
        assert!(!ledger.contains(6));
        assert_eq!(
            gone_hwnd(
                &Event::Reattached {
                    hwnd: 6,
                    cause: Cause::Resumed
                },
                |_| false
            ),
            None
        );
    }

    #[test]
    fn taking_an_unknown_window_reports_it_was_not_ours() {
        let mut ledger = Ledger::default();
        assert!(!ledger.take(123));
        assert!(!ledger.take(123));
    }
}
