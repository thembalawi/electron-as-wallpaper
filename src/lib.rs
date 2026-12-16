//! Calls that take a window run on the thread that owns it: Electron's main process thread, which is also the
//! process's main thread.
//! Events reach JavaScript through a non-blocking threadsafe function, because the core calls its sink from
//! library threads that must never wait.

#![deny(clippy::all)]

mod convert;
mod transparent;
mod wheel;

use napi::bindgen_prelude::{Buffer, Unknown};
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi::{Error, Result, Status};
use napi_derive::napi;
use serde_json::Value;

use convert::{NativeAttachOptions, NativeInput, NativePlacement};

type EventCallback = ThreadsafeFunction<Value, Unknown<'static>, Value, Status, false, true>;

fn core_error(error: as_wallpaper::Error) -> Error {
    Error::from_reason(error.to_string())
}

fn argument_error(message: String) -> Error {
    Error::new(Status::InvalidArg, message)
}

fn hwnd(handle: &Buffer) -> Result<isize> {
    convert::hwnd_from_bytes(handle, convert::HANDLE_LAYOUT).map_err(argument_error)
}

#[napi]
pub fn init(callback: EventCallback) -> Result<()> {
    as_wallpaper::init(move |event: as_wallpaper::Event| {
        transparent::on_event(&event);
        if let Some(value) = convert::event_json(&event) {
            // Dropped when the queue is full: a library thread must never wait.
            let _ = callback.call(value, ThreadsafeFunctionCallMode::NonBlocking);
        }
    })
    .map_err(core_error)
}

#[napi]
pub fn attach(handle: Buffer, options: Option<NativeAttachOptions>) -> Result<Value> {
    let hwnd = hwnd(&handle)?;
    let options = options.unwrap_or_default();
    let placement = match &options.placement {
        Some(native) => convert::placement(native).map_err(argument_error)?,
        None => as_wallpaper::Placement::Keep,
    };
    let input = convert::input(options.input.as_ref(), Default::default());
    let layered_now = if options.transparent.unwrap_or(false) {
        transparent::layer(hwnd).map_err(Error::from_reason)?
    } else {
        false
    };
    match as_wallpaper::attach(hwnd, as_wallpaper::AttachOptions { placement, input }) {
        Ok(info) => Ok(convert::attached_json(&info)),
        Err(error) => {
            if layered_now {
                transparent::unlayer(hwnd);
            }
            Err(core_error(error))
        }
    }
}

#[napi]
pub fn detach(handle: Buffer) -> Result<()> {
    let hwnd = hwnd(&handle)?;
    // The core reports Detached synchronously inside detach and restores the style it captured, layering
    // included, so the ledger is taken first.
    let ours = transparent::take(hwnd);
    let result = as_wallpaper::detach(hwnd);
    if ours {
        match &result {
            Ok(()) | Err(as_wallpaper::Error::NotAttached) => transparent::clear(hwnd),
            Err(_) => transparent::restore(hwnd),
        }
    }
    result.map_err(core_error)
}

#[napi]
pub fn unlayer(handle: Buffer) -> Result<()> {
    let hwnd = hwnd(&handle)?;
    // A late attach-failed can arrive after a retry attached the window again: leave a window the core still
    // manages.
    let managed = as_wallpaper::state(hwnd).is_some_and(|s| s.attached || s.pending);
    if !managed {
        transparent::unlayer(hwnd);
    }
    Ok(())
}

#[napi]
pub fn wheel_settings() -> Value {
    let (lines, chars) = wheel::settings();
    convert::wheel_json(lines, chars)
}

#[napi]
pub fn set_level(handle: Buffer, level: String) -> Result<()> {
    let hwnd = hwnd(&handle)?;
    let level = convert::level(&level).map_err(argument_error)?;
    as_wallpaper::set_level(hwnd, level).map_err(core_error)
}

#[napi]
pub fn set_input(handle: Buffer, input: NativeInput) -> Result<()> {
    let hwnd = hwnd(&handle)?;
    let current = as_wallpaper::state(hwnd)
        .map(|state| state.input)
        .unwrap_or_default();
    as_wallpaper::set_input(hwnd, convert::input(Some(&input), current)).map_err(core_error)
}

#[napi]
pub fn set_placement(handle: Buffer, placement: NativePlacement) -> Result<()> {
    let hwnd = hwnd(&handle)?;
    let placement = convert::placement(&placement).map_err(argument_error)?;
    as_wallpaper::set_placement(hwnd, placement).map_err(core_error)
}

#[napi]
pub fn state(handle: Buffer) -> Result<Option<Value>> {
    let hwnd = hwnd(&handle)?;
    Ok(as_wallpaper::state(hwnd).map(|state| convert::state_json(&state)))
}

#[napi]
pub fn visibility() -> Vec<Value> {
    as_wallpaper::visibility()
        .iter()
        .map(convert::visibility_json)
        .collect()
}

#[napi]
pub fn monitors() -> Result<Vec<Value>> {
    let monitors = as_wallpaper::monitors().map_err(core_error)?;
    Ok(monitors.iter().map(convert::monitor_json).collect())
}

#[napi]
pub fn capabilities() -> Value {
    convert::capabilities_json(&as_wallpaper::capabilities())
}

#[napi]
pub fn dump_desktop() -> String {
    as_wallpaper::dump_desktop()
}

#[napi]
pub fn repaint_desktop() -> Result<()> {
    as_wallpaper::repaint_desktop().map_err(core_error)
}

#[napi]
pub fn desktop_icons_visible() -> Result<bool> {
    as_wallpaper::desktop_icons_visible().map_err(core_error)
}

#[napi]
pub fn set_desktop_icons_visible(visible: bool) -> Result<()> {
    as_wallpaper::set_desktop_icons_visible(visible).map_err(core_error)
}
