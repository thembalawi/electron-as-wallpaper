pub fn settings() -> (Option<u32>, Option<u32>) {
    (sys::read(sys::Kind::Lines), sys::read(sys::Kind::Chars))
}

#[cfg(windows)]
mod sys {
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETWHEELSCROLLCHARS, SPI_GETWHEELSCROLLLINES,
        SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    };

    pub enum Kind {
        Lines,
        Chars,
    }

    pub fn read(kind: Kind) -> Option<u32> {
        let action = match kind {
            Kind::Lines => SPI_GETWHEELSCROLLLINES,
            Kind::Chars => SPI_GETWHEELSCROLLCHARS,
        };
        let mut value: u32 = 0;
        unsafe {
            SystemParametersInfoW(
                action,
                0,
                Some((&mut value as *mut u32).cast()),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
        }
        .ok()
        .map(|_| value)
    }
}

#[cfg(not(windows))]
mod sys {
    pub enum Kind {
        Lines,
        Chars,
    }

    pub fn read(_kind: Kind) -> Option<u32> {
        None
    }
}
