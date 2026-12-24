//! "Follow me" on an Insta360 Link (lib/cameraFollow.ts): the camera's own person tracking.
//!
//! Pan, tilt and zoom are standard camera controls and the page moves them itself. Tracking isn't: it is one
//! byte in the camera's vendor extension unit (A8BD5DF2-1A98-474E-8DD0-D92672D194FA, control 2: 1 on, 0 off),
//! which Windows' own camera driver passes through while a call streams. The control was worked out by
//! illegalstudio/linkctl (MIT, github.com/illegalstudio/linkctl, docs/research.md); no code is taken from it.
//!
//! Only a camera with Insta360's USB vendor id is ever opened, only that control is written, and only with 0
//! or 1, from a person's press in the page. A camera without the control, or one that answers with anything but
//! 0 or 1, is an error, and the page then draws no switch.

/// whether the Link the page calls `label` follows whoever it sees now
#[tauri::command]
pub async fn camera_follow(label: String) -> Result<bool, String> {
    on_its_own_thread(move || link::follow(&label, None)).await
}

/// switch it; answers what the camera says afterwards
#[tauri::command]
pub async fn set_camera_follow(label: String, on: bool) -> Result<bool, String> {
    on_its_own_thread(move || link::follow(&label, Some(on))).await
}

async fn on_its_own_thread(work: impl FnOnce() -> Result<bool, String> + Send + 'static) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

/// the camera's answer: exactly one byte, 0 or 1
#[cfg_attr(not(windows), allow(dead_code))]
fn answer(bytes: &[u8]) -> Result<bool, String> {
    match bytes {
        [0] => Ok(false),
        [1] => Ok(true),
        _ => Err("The camera's tracking can't be read".into()),
    }
}

/// a browser's name for a camera ends with its USB ids: "Insta360 Link 2 (2e1a:4c04)"
#[cfg_attr(not(windows), allow(dead_code))]
fn same_camera(label: &str, name: &str) -> bool {
    !name.is_empty() && label.split(" (").next() == Some(name)
}

#[cfg(not(windows))]
mod link {
    pub fn follow(_label: &str, _set: Option<bool>) -> Result<bool, String> {
        Err("Only on Windows".into())
    }
}

#[cfg(windows)]
mod link {
    use super::{answer, same_camera};
    use std::ffi::c_void;
    use windows::core::{Interface, GUID, PCWSTR};
    use windows::Win32::Media::DirectShow::{IBaseFilter, ICreateDevEnum};
    use windows::Win32::Media::KernelStreaming::{IKsControl, IKsTopologyInfo, KSIDENTIFIER};
    use windows::Win32::Media::MediaFoundation::{CLSID_SystemDeviceEnum, CLSID_VideoInputDeviceCategory};
    use windows::Win32::System::Com::StructuredStorage::IPropertyBag;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IMoniker, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Variant::VARIANT;

    const INSTA360: &str = "vid_2e1a";
    const TRACKING_UNIT: GUID = GUID::from_u128(0xA8BD5DF2_1A98_474E_8DD0_D92672D194FA);
    const TRACKING: u32 = 2;
    /// KSNODETYPE_DEV_SPECIFIC: how Windows' camera driver names an extension unit
    const EXTENSION_UNIT: GUID = GUID::from_u128(0x941C7AC0_C559_11D0_8A2B_00A0C9255AC1);
    const GET: u32 = 0x1;
    const SET: u32 = 0x2;
    const ON_NODE: u32 = 0x1000_0000;

    /// KSP_NODE: a property of one node of the camera
    #[repr(C, align(8))]
    struct OfNode {
        set: GUID,
        id: u32,
        flags: u32,
        node: u32,
        reserved: u32,
    }

    struct Com;
    impl Com {
        fn start() -> windows::core::Result<Self> {
            unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok()? };
            Ok(Com)
        }
    }
    impl Drop for Com {
        fn drop(&mut self) {
            unsafe { CoUninitialize() }
        }
    }

    pub fn follow(label: &str, set: Option<bool>) -> Result<bool, String> {
        let _com = Com::start().map_err(said)?;
        let camera = find(label).map_err(said)?.ok_or("That camera isn't an Insta360 Link on this computer")?;
        let (control, node) = tracking(&camera).map_err(said)?.ok_or("This camera has no tracking to switch")?;
        // read first: a control that doesn't answer like the Link's is never written
        let now = read(&control, node)?;
        match set {
            Some(on) if on != now => {
                write(&control, node, on).map_err(said)?;
                match read(&control, node)? {
                    after if after == on => Ok(after),
                    _ => Err("The camera didn't take it".into()),
                }
            }
            _ => Ok(now),
        }
    }

    fn said(e: windows::core::Error) -> String {
        e.message()
    }

    fn find(label: &str) -> windows::core::Result<Option<IBaseFilter>> {
        unsafe {
            let devices: ICreateDevEnum = CoCreateInstance(&CLSID_SystemDeviceEnum, None, CLSCTX_INPROC_SERVER)?;
            let mut list = None;
            devices.CreateClassEnumerator(&CLSID_VideoInputDeviceCategory, &mut list, 0)?;
            let Some(list) = list else { return Ok(None) };
            let mut next: [Option<IMoniker>; 1] = [None];
            while list.Next(&mut next, None).is_ok() {
                let Some(device) = next[0].take() else { break };
                let about: IPropertyBag = device.BindToStorage(None, None)?;
                let text = |key: PCWSTR| -> String {
                    let mut v = VARIANT::default();
                    match about.Read(key, &mut v, None) {
                        Ok(()) => windows::core::BSTR::try_from(&v).map(|s| s.to_string()).unwrap_or_default(),
                        Err(_) => String::new(),
                    }
                };
                let path = text(windows::core::w!("DevicePath")).to_lowercase();
                if path.contains(INSTA360) && same_camera(label, &text(windows::core::w!("FriendlyName"))) {
                    return device.BindToObject(None, None).map(Some);
                }
            }
            Ok(None)
        }
    }

    /// the extension unit that holds the tracking control
    fn tracking(camera: &IBaseFilter) -> windows::core::Result<Option<(IKsControl, u32)>> {
        unsafe {
            let nodes: IKsTopologyInfo = camera.cast()?;
            let control: IKsControl = camera.cast()?;
            for node in 0..nodes.NumNodes()? {
                if nodes.get_NodeType(node)? == EXTENSION_UNIT && read(&control, node).is_ok() {
                    return Ok(Some((control, node)));
                }
            }
            Ok(None)
        }
    }

    fn property(control: &IKsControl, node: u32, flags: u32, data: &mut [u8]) -> windows::core::Result<usize> {
        let of = OfNode { set: TRACKING_UNIT, id: TRACKING, flags: flags | ON_NODE, node, reserved: 0 };
        let mut got = 0u32;
        unsafe {
            control.KsProperty(
                (&of as *const OfNode).cast::<KSIDENTIFIER>(),
                size_of::<OfNode>() as u32,
                data.as_mut_ptr().cast::<c_void>(),
                data.len() as u32,
                &mut got,
            )?;
        }
        Ok((got as usize).min(data.len()))
    }

    fn read(control: &IKsControl, node: u32) -> Result<bool, String> {
        let mut byte = [0xFFu8; 1];
        let got = property(control, node, GET, &mut byte).map_err(said)?;
        answer(&byte[..got])
    }

    fn write(control: &IKsControl, node: u32, on: bool) -> windows::core::Result<()> {
        property(control, node, SET, &mut [u8::from(on)]).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_plain_yes_or_no_is_an_answer() {
        assert_eq!(answer(&[0]), Ok(false));
        assert_eq!(answer(&[1]), Ok(true));
        assert!(answer(&[]).is_err());
        assert!(answer(&[0xFF]).is_err());
        assert!(answer(&[1, 0]).is_err());
    }

    #[test]
    fn the_browsers_name_finds_its_own_camera_only() {
        assert!(same_camera("Insta360 Link 2 (2e1a:4c04)", "Insta360 Link 2"));
        assert!(same_camera("Insta360 Link 2", "Insta360 Link 2"));
        assert!(!same_camera("Insta360 Link 2 (2e1a:4c04)", "Insta360 Link"));
        assert!(!same_camera("Integrated Camera (04f2:b6d9)", "Insta360 Link 2"));
        assert!(!same_camera("", ""));
    }
}
