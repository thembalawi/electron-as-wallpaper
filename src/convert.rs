use as_wallpaper::{
    Attached, Capabilities, Cause, DesktopMode, Event, Icons, InputEvent, InputOptions, Keyboard,
    Level, Modifiers, Monitor, MonitorSelector, MonitorVisibility, MouseButton, Placement, Rect,
    WindowState,
};
use serde_json::{json, Value};

#[napi_derive::napi(object)]
#[derive(Debug, Clone, Default, PartialEq)]
pub struct NativePlacement {
    pub kind: String,
    pub index: Option<u32>,
    pub device: Option<String>,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: Option<i32>,
    pub height: Option<i32>,
}

#[napi_derive::napi(object)]
#[derive(Debug, Clone, Default, PartialEq)]
pub struct NativeInput {
    pub mouse: Option<bool>,
    pub keyboard: Option<bool>,
}

#[napi_derive::napi(object)]
#[derive(Debug, Clone, Default, PartialEq)]
pub struct NativeAttachOptions {
    pub placement: Option<NativePlacement>,
    pub input: Option<NativeInput>,
    pub transparent: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HandleLayout {
    Pointer,
    /// Electron's Linux handle is a 4-byte `uint32`; only the first 4 bytes are read, so an 8-byte `Window`
    /// decodes the same.
    Xid,
}

pub const HANDLE_LAYOUT: HandleLayout = if cfg!(target_os = "linux") {
    HandleLayout::Xid
} else {
    HandleLayout::Pointer
};

fn head<const N: usize>(bytes: &[u8]) -> Result<[u8; N], String> {
    bytes
        .get(..N)
        .and_then(|head| head.try_into().ok())
        .ok_or_else(|| {
            format!(
                "invalid argument: the window handle buffer has {} bytes, expected {N}",
                bytes.len()
            )
        })
}

pub fn hwnd_from_bytes(bytes: &[u8], layout: HandleLayout) -> Result<isize, String> {
    let hwnd = match layout {
        HandleLayout::Pointer => {
            isize::from_le_bytes(head::<{ std::mem::size_of::<isize>() }>(bytes)?)
        }
        HandleLayout::Xid => isize::try_from(u32::from_le_bytes(head::<4>(bytes)?))
            .map_err(|_| "invalid argument: the X11 window ID does not fit a handle")?,
    };
    if hwnd == 0 {
        return Err("invalid argument: the window handle is null".into());
    }
    Ok(hwnd)
}

pub fn hwnd_text(hwnd: isize) -> String {
    hwnd.to_string()
}

fn need<T: Copy>(value: Option<T>, field: &str, kind: &str) -> Result<T, String> {
    value.ok_or_else(|| format!("invalid argument: placement `{kind}` needs `{field}`"))
}

pub fn placement(native: &NativePlacement) -> Result<Placement, String> {
    let kind = native.kind.as_str();
    Ok(match kind {
        "keep" => Placement::Keep,
        "span" => Placement::Span,
        "primary" => Placement::Monitor(MonitorSelector::Primary),
        "index" => Placement::Monitor(MonitorSelector::Index(
            need(native.index, "index", kind)? as usize
        )),
        "device" => match &native.device {
            Some(device) if !device.is_empty() => {
                Placement::Monitor(MonitorSelector::Device(device.clone()))
            }
            _ => return Err("invalid argument: placement `device` needs `device`".into()),
        },
        "rect" => Placement::Rect(Rect::new(
            need(native.x, "x", kind)?,
            need(native.y, "y", kind)?,
            need(native.width, "width", kind)?,
            need(native.height, "height", kind)?,
        )),
        other => {
            return Err(format!(
                "invalid argument: unknown placement kind `{other}`"
            ))
        }
    })
}

pub fn input(native: Option<&NativeInput>, current: InputOptions) -> InputOptions {
    match native {
        None => current,
        Some(native) => InputOptions {
            mouse: native.mouse.unwrap_or(current.mouse),
            keyboard: native.keyboard.unwrap_or(current.keyboard),
        },
    }
}

pub fn level(name: &str) -> Result<Level, String> {
    match name {
        "normal" => Ok(Level::Normal),
        "pinned" => Ok(Level::Pinned),
        "desktop" => Ok(Level::Desktop),
        other => Err(format!("invalid argument: unknown level `{other}`")),
    }
}

fn level_name(level: Level) -> &'static str {
    match level {
        Level::Normal => "normal",
        Level::Pinned => "pinned",
        Level::Desktop => "desktop",
    }
}

fn mode_name(mode: DesktopMode) -> &'static str {
    match mode {
        DesktopMode::Raised => "raised",
        DesktopMode::Classic => "classic",
        DesktopMode::DesktopType => "desktopType",
        DesktopMode::DesktopLevel => "desktopLevel",
        _ => "unknown",
    }
}

fn icons_name(icons: Icons) -> &'static str {
    match icons {
        Icons::Above => "above",
        Icons::Covered => "covered",
        Icons::Absent => "absent",
        _ => "unknown",
    }
}

fn keyboard_name(keyboard: Keyboard) -> &'static str {
    match keyboard {
        Keyboard::Available => "available",
        Keyboard::NeedsPermission => "needsPermission",
        Keyboard::Unavailable => "unavailable",
        _ => "unknown",
    }
}

fn cause_name(cause: Cause) -> &'static str {
    match cause {
        Cause::ShellRestarted => "shellRestarted",
        Cause::LayerRebuilt => "layerRebuilt",
        Cause::Unlocked => "unlocked",
        Cause::Resumed => "resumed",
        Cause::DisplayChanged => "displayChanged",
        Cause::Verification => "verification",
        _ => "unknown",
    }
}

fn button_name(button: MouseButton) -> &'static str {
    match button {
        MouseButton::Left => "left",
        MouseButton::Right => "right",
        MouseButton::Middle => "middle",
        MouseButton::Back => "back",
        MouseButton::Forward => "forward",
        _ => "unknown",
    }
}

pub fn rect_json(rect: Rect) -> Value {
    json!({ "x": rect.x, "y": rect.y, "width": rect.width, "height": rect.height })
}

fn modifiers_json(m: Modifiers) -> Value {
    json!({ "shift": m.shift, "control": m.control, "alt": m.alt, "meta": m.meta })
}

pub fn placement_json(placement: &Placement) -> Value {
    match placement {
        Placement::Keep => json!("keep"),
        Placement::Span => json!("span"),
        Placement::Monitor(MonitorSelector::Primary) => json!({ "monitor": "primary" }),
        Placement::Monitor(MonitorSelector::Index(index)) => json!({ "monitor": index }),
        Placement::Monitor(MonitorSelector::Device(device)) => json!({ "monitor": device }),
        Placement::Monitor(MonitorSelector::Containing(point)) => {
            json!({ "monitor": { "x": point.x, "y": point.y } })
        }
        Placement::Rect(rect) => rect_json(*rect),
    }
}

pub fn attached_json(info: &Attached) -> Value {
    json!({
        "mode": mode_name(info.mode),
        "rect": rect_json(info.rect),
        "scale": info.scale,
        "monitor": info.monitor,
        "pending": info.pending,
        "icons": icons_name(info.icons),
    })
}

pub fn state_json(state: &WindowState) -> Value {
    json!({
        "attached": state.attached,
        "pending": state.pending,
        "level": level_name(state.level),
        "placement": placement_json(&state.placement),
        "input": { "mouse": state.input.mouse, "keyboard": state.input.keyboard },
        "rect": rect_json(state.rect),
        "scale": state.scale,
        "monitor": state.monitor,
        "icons": icons_name(state.icons),
    })
}

pub fn monitor_json(monitor: &Monitor) -> Value {
    json!({
        "device": monitor.device,
        "primary": monitor.primary,
        "rect": rect_json(monitor.rect),
        "workArea": rect_json(monitor.work_area),
        "scale": monitor.scale,
    })
}

pub fn visibility_json(v: &MonitorVisibility) -> Value {
    json!({
        "monitor": v.monitor,
        "hwnds": v.hwnds.iter().map(|h| hwnd_text(*h)).collect::<Vec<_>>(),
        "visible": v.visible,
        "reasons": v.reasons.names(),
    })
}

pub fn capabilities_json(c: &Capabilities) -> Value {
    json!({
        "supported": c.supported,
        "build": c.build,
        "mode": c.mode.map(mode_name),
        "remoteSession": c.remote_session,
        "icons": icons_name(c.icons),
        "keyboard": keyboard_name(c.keyboard),
    })
}

pub fn input_json(event: &InputEvent) -> Option<Value> {
    Some(match event {
        InputEvent::MouseMove { x, y, modifiers } => json!({
            "kind": "mouseMove", "x": x, "y": y, "modifiers": modifiers_json(*modifiers),
        }),
        InputEvent::MouseDown {
            x,
            y,
            button,
            click_count,
            modifiers,
        } => json!({
            "kind": "mouseDown", "x": x, "y": y, "button": button_name(*button),
            "clickCount": click_count, "modifiers": modifiers_json(*modifiers),
        }),
        InputEvent::MouseUp {
            x,
            y,
            button,
            click_count,
            modifiers,
        } => json!({
            "kind": "mouseUp", "x": x, "y": y, "button": button_name(*button),
            "clickCount": click_count, "modifiers": modifiers_json(*modifiers),
        }),
        InputEvent::Wheel {
            x,
            y,
            delta_x,
            delta_y,
            modifiers,
        } => json!({
            "kind": "wheel", "x": x, "y": y, "deltaX": delta_x, "deltaY": delta_y,
            "modifiers": modifiers_json(*modifiers),
        }),
        InputEvent::MouseLeave => json!({ "kind": "mouseLeave" }),
        InputEvent::Key {
            vk,
            scan,
            down,
            repeat,
            text,
            modifiers,
        } => json!({
            "kind": "key", "vk": vk, "scan": scan, "down": down, "repeat": repeat,
            "text": text, "modifiers": modifiers_json(*modifiers),
        }),
        _ => return None,
    })
}

pub fn event_json(event: &Event) -> Option<Value> {
    Some(match event {
        Event::Attached { hwnd, info } => {
            let mut value = attached_json(info);
            value["type"] = json!("attached");
            value["hwnd"] = json!(hwnd_text(*hwnd));
            value
        }
        Event::AttachFailed { hwnd, error, dump } => json!({
            "type": "attach-failed", "hwnd": hwnd_text(*hwnd), "error": error.to_string(), "dump": dump,
        }),
        Event::Reattached { hwnd, cause } => json!({
            "type": "reattached", "hwnd": hwnd_text(*hwnd), "cause": cause_name(*cause),
        }),
        Event::Detached { hwnd } => json!({ "type": "detached", "hwnd": hwnd_text(*hwnd) }),
        Event::Lost { hwnd, cause } => json!({
            "type": "lost", "hwnd": hwnd_text(*hwnd), "cause": cause_name(*cause),
        }),
        Event::Geometry {
            hwnd,
            rect,
            scale,
            monitor,
        } => json!({
            "type": "geometry", "hwnd": hwnd_text(*hwnd), "rect": rect_json(*rect),
            "scale": scale, "monitor": monitor,
        }),
        Event::Visibility(v) => {
            let mut value = visibility_json(v);
            value["type"] = json!("visibility");
            value
        }
        Event::Input { hwnd, event } => json!({
            "type": "input", "hwnd": hwnd_text(*hwnd), "input": input_json(event)?,
        }),
        Event::ShellRestarted { crash_loop } => {
            json!({ "type": "shell-restarted", "crashLoop": crash_loop })
        }
        _ => return None,
    })
}

pub const WHEEL_PAGESCROLL: u32 = u32::MAX;
pub const DEFAULT_WHEEL_AMOUNT: u32 = 3;

/// A failed read and page scrolling fall back to 3; 0 means scrolling is off.
pub fn wheel_amount(raw: Option<u32>) -> u32 {
    match raw {
        None | Some(WHEEL_PAGESCROLL) => DEFAULT_WHEEL_AMOUNT,
        Some(amount) => amount,
    }
}

pub fn wheel_json(lines: Option<u32>, chars: Option<u32>) -> Value {
    json!({
        "lines": wheel_amount(lines),
        "chars": wheel_amount(chars),
        "page": lines == Some(WHEEL_PAGESCROLL),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    use HandleLayout::{Pointer, Xid};

    #[test]
    fn reads_the_handle_at_pointer_width() {
        let value: isize = 0x0000_1234_0056_789a_u64 as isize;
        let mut bytes = value.to_le_bytes().to_vec();
        assert_eq!(hwnd_from_bytes(&bytes, Pointer), Ok(value));
        bytes.extend_from_slice(&[0xff; 4]);
        assert_eq!(hwnd_from_bytes(&bytes, Pointer), Ok(value));
    }

    #[test]
    fn keeps_the_high_half_of_the_handle() {
        let value = (1isize << 40) | 0x10;
        assert_eq!(hwnd_from_bytes(&value.to_le_bytes(), Pointer), Ok(value));
    }

    #[test]
    fn refuses_short_and_null_handles() {
        assert!(hwnd_from_bytes(&[1, 2, 3], Pointer)
            .unwrap_err()
            .contains("bytes"));
        assert!(hwnd_from_bytes(&0isize.to_le_bytes(), Pointer)
            .unwrap_err()
            .contains("null"));
        assert!(hwnd_from_bytes(&[1, 2, 3], Xid)
            .unwrap_err()
            .contains("expected 4"));
        assert!(hwnd_from_bytes(&[0; 4], Xid).unwrap_err().contains("null"));
    }

    #[test]
    fn reads_an_x11_window_id_from_four_bytes() {
        assert_eq!(
            hwnd_from_bytes(&0x00a0_0002u32.to_le_bytes(), Xid),
            Ok(0x00a0_0002)
        );
        assert_eq!(
            hwnd_from_bytes(&u32::MAX.to_le_bytes(), Xid),
            Ok(isize::try_from(u32::MAX).unwrap())
        );
        assert_eq!(
            hwnd_from_bytes(&0x0420_0007u64.to_le_bytes(), Xid),
            Ok(0x0420_0007)
        );
    }

    #[test]
    fn the_handle_layout_follows_the_target() {
        let expected = if cfg!(target_os = "linux") {
            Xid
        } else {
            Pointer
        };
        assert_eq!(HANDLE_LAYOUT, expected);
    }

    #[test]
    fn handle_text_is_the_signed_decimal() {
        assert_eq!(hwnd_text(131_844), "131844");
        assert_eq!(hwnd_text(-2), "-2");
    }
}
