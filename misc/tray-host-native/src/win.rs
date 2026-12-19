//! The Win32 surface this host needs, declared inline.
//!
//! Deliberately no `windows`/`windows-sys` crate: the whole API used here is about two dozen
//! functions and four structs, and declaring them costs less than adding a crate graph the kit
//! would then have to vendor, audit and keep building offline.
#![allow(non_snake_case, non_camel_case_types, clippy::upper_case_acronyms)]

use std::ffi::c_void;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::ptr::null_mut;

pub type HANDLE = *mut c_void;
pub type HWND = *mut c_void;
pub type HICON = *mut c_void;
pub type HMENU = *mut c_void;
pub type HINSTANCE = *mut c_void;
pub type LRESULT = isize;
pub type WPARAM = usize;
pub type LPARAM = isize;

pub const WM_DESTROY: u32 = 0x0002;
pub const WM_TIMER: u32 = 0x0113;
pub const WM_COMMAND: u32 = 0x0111;
pub const WM_RBUTTONUP: u32 = 0x0205;
pub const WM_LBUTTONDBLCLK: u32 = 0x0203;
/// Tray icon callback.
pub const WM_APP_TRAY: u32 = 0x0400 + 1;
/// A background worker finished; wParam carries its outcome.
pub const WM_APP_WORKER_DONE: u32 = 0x0400 + 2;
/// Background health tick has a UI update (tip/balloon); lParam holds a boxed `HealthUiUpdate`.
pub const WM_APP_HEALTH_UPDATE: u32 = 0x0400 + 3;

pub const NIM_ADD: u32 = 0;
pub const NIM_MODIFY: u32 = 1;
pub const NIM_DELETE: u32 = 2;
pub const NIF_MESSAGE: u32 = 0x01;
pub const NIF_ICON: u32 = 0x02;
pub const NIF_TIP: u32 = 0x04;
pub const NIF_INFO: u32 = 0x10;

pub const NIIF_INFO: u32 = 0x01;
pub const NIIF_WARNING: u32 = 0x02;
pub const NIIF_ERROR: u32 = 0x03;

pub const MF_STRING: u32 = 0x0000;
pub const MF_SEPARATOR: u32 = 0x0800;
pub const MF_GRAYED: u32 = 0x0001;
pub const TPM_RIGHTBUTTON: u32 = 0x0002;

pub const IMAGE_ICON: u32 = 1;
pub const LR_LOADFROMFILE: u32 = 0x0010;
pub const LR_DEFAULTSIZE: u32 = 0x0040;

pub const MB_OK: u32 = 0x0000;
pub const MB_ICONWARNING: u32 = 0x0030;
pub const MB_ICONERROR: u32 = 0x0010;

pub const ERROR_ALREADY_EXISTS: u32 = 183;

#[repr(C)]
pub struct NOTIFYICONDATAW {
    pub cbSize: u32,
    pub hWnd: HWND,
    pub uID: u32,
    pub uFlags: u32,
    pub uCallbackMessage: u32,
    pub hIcon: HICON,
    pub szTip: [u16; 128],
    pub dwState: u32,
    pub dwStateMask: u32,
    pub szInfo: [u16; 256],
    pub uVersion: u32,
    pub szInfoTitle: [u16; 64],
    pub dwInfoFlags: u32,
    pub guidItem: [u8; 16],
    pub hBalloonIcon: HICON,
}

#[repr(C)]
pub struct WNDCLASSW {
    pub style: u32,
    pub lpfnWndProc: Option<unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT>,
    pub cbClsExtra: i32,
    pub cbWndExtra: i32,
    pub hInstance: HINSTANCE,
    pub hIcon: HICON,
    pub hCursor: *mut c_void,
    pub hbrBackground: *mut c_void,
    pub lpszMenuName: *const u16,
    pub lpszClassName: *const u16,
}

#[repr(C)]
pub struct MSG {
    pub hwnd: HWND,
    pub message: u32,
    pub wParam: WPARAM,
    pub lParam: LPARAM,
    pub time: u32,
    pub pt: POINT,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct POINT {
    pub x: i32,
    pub y: i32,
}

#[repr(C)]
#[derive(Default)]
pub struct SYSTEMTIME {
    pub wYear: u16,
    pub wMonth: u16,
    pub wDayOfWeek: u16,
    pub wDay: u16,
    pub wHour: u16,
    pub wMinute: u16,
    pub wSecond: u16,
    pub wMilliseconds: u16,
}

#[link(name = "kernel32")]
extern "system" {
    pub fn CreateMutexW(attrs: *mut c_void, initial_owner: i32, name: *const u16) -> HANDLE;
    pub fn ReleaseMutex(h: HANDLE) -> i32;
    pub fn GetLastError() -> u32;
    pub fn GetModuleHandleW(name: *const u16) -> HINSTANCE;
    pub fn CloseHandle(h: HANDLE) -> i32;
    pub fn GetLocalTime(t: *mut SYSTEMTIME);
    pub fn OpenProcess(access: u32, inherit: i32, pid: u32) -> HANDLE;
    pub fn GetExitCodeProcess(h: HANDLE, code: *mut u32) -> i32;
    pub fn WaitForSingleObject(h: HANDLE, ms: u32) -> u32;
    pub fn GetTickCount64() -> u64;
}

/// Open `pid` so its end can be waited for and its exit code read. None when it cannot be opened
/// (already gone and reaped, or another user's). The handle travels as a `usize` because a raw
/// HANDLE is not `Send`, and the wait belongs on its own thread.
pub fn open_for_exit(pid: u32) -> Option<usize> {
    const SYNCHRONIZE: u32 = 0x0010_0000;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    let h = unsafe { OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    (!h.is_null()).then_some(h as usize)
}

/// Block until the process behind a handle from `open_for_exit` ends, close the handle, and
/// return the exit code Windows recorded for it.
pub fn wait_for_exit(handle: usize) -> Option<u32> {
    const INFINITE: u32 = 0xFFFF_FFFF;
    let h = handle as HANDLE;
    unsafe {
        WaitForSingleObject(h, INFINITE);
        let mut code = 0u32;
        let ok = GetExitCodeProcess(h, &mut code) != 0;
        CloseHandle(h);
        ok.then_some(code)
    }
}

/// When this machine booted, in epoch ms: the same moment crash-sentinel.mjs records as a run
/// file's `bootedAt`, so a live pid on a file from an earlier boot is known to be recycled.
pub fn boot_time_ms() -> Option<f64> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?;
    Some(now.as_millis() as f64 - unsafe { GetTickCount64() } as f64)
}

/// Is `pid` a running process? Used to tell a crashed daemon's leftover run file from a live one.
/// A process we cannot open at all is treated as gone: every daemon this host starts runs as the
/// same user, so "cannot open" means "not ours to worry about".
pub fn pid_alive(pid: u32) -> bool {
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const STILL_ACTIVE: u32 = 259;
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return false;
        }
        let mut code = 0u32;
        let ok = GetExitCodeProcess(h, &mut code) != 0;
        CloseHandle(h);
        ok && code == STILL_ACTIVE
    }
}

/// Local wall-clock stamp, `YYYY-MM-DD HH:MM:SS`, for log lines a human reads beside Windows'
/// own timestamps. LOCAL rather than UTC on purpose: the tray's log is correlated by hand against
/// Event Viewer and Task Scheduler, both of which show local time.
pub fn local_timestamp() -> String {
    let mut t = SYSTEMTIME::default();
    unsafe { GetLocalTime(&mut t) };
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond
    )
}

/// The local clock, `HH:MM:SS`, of the moment `after` from now: the time a wait ends, for a line a
/// human reads. Adds to the local clock, so it does not account for a daylight-saving change that
/// falls inside the wait.
pub fn local_clock_after(after: std::time::Duration) -> String {
    let mut t = SYSTEMTIME::default();
    unsafe { GetLocalTime(&mut t) };
    let now = u64::from(t.wHour) * 3600 + u64::from(t.wMinute) * 60 + u64::from(t.wSecond);
    let at = (now + after.as_secs()) % 86_400;
    format!("{:02}:{:02}:{:02}", at / 3600, at / 60 % 60, at % 60)
}

#[link(name = "user32")]
extern "system" {
    pub fn RegisterClassW(c: *const WNDCLASSW) -> u16;
    pub fn CreateWindowExW(
        ex: u32,
        class: *const u16,
        name: *const u16,
        style: u32,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        parent: HWND,
        menu: HMENU,
        inst: HINSTANCE,
        param: *mut c_void,
    ) -> HWND;
    pub fn DestroyWindow(h: HWND) -> i32;
    pub fn DefWindowProcW(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT;
    pub fn GetMessageW(msg: *mut MSG, h: HWND, min: u32, max: u32) -> i32;
    pub fn TranslateMessage(msg: *const MSG) -> i32;
    pub fn DispatchMessageW(msg: *const MSG) -> LRESULT;
    pub fn PostQuitMessage(code: i32);
    pub fn PostMessageW(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> i32;
    pub fn SetTimer(h: HWND, id: usize, ms: u32, proc_: *mut c_void) -> usize;
    pub fn KillTimer(h: HWND, id: usize) -> i32;
    pub fn CreatePopupMenu() -> HMENU;
    pub fn AppendMenuW(menu: HMENU, flags: u32, id: usize, item: *const u16) -> i32;
    pub fn DestroyMenu(menu: HMENU) -> i32;
    pub fn TrackPopupMenu(
        menu: HMENU,
        flags: u32,
        x: i32,
        y: i32,
        reserved: i32,
        hwnd: HWND,
        rect: *const c_void,
    ) -> i32;
    pub fn GetCursorPos(p: *mut POINT) -> i32;
    pub fn SetForegroundWindow(h: HWND) -> i32;
    pub fn LoadImageW(
        inst: HINSTANCE,
        name: *const u16,
        kind: u32,
        cx: i32,
        cy: i32,
        flags: u32,
    ) -> HICON;
    pub fn MessageBoxW(h: HWND, text: *const u16, caption: *const u16, kind: u32) -> i32;
    /// Resolves a system-wide message name to its id. Needed for "TaskbarCreated", the broadcast
    /// every tray app must listen for (see main.rs's handler).
    pub fn RegisterWindowMessageW(name: *const u16) -> u32;
}

#[link(name = "shell32")]
extern "system" {
    pub fn Shell_NotifyIconW(msg: u32, data: *mut NOTIFYICONDATAW) -> i32;
    pub fn ShellExecuteW(
        hwnd: HWND,
        verb: *const u16,
        file: *const u16,
        params: *const u16,
        dir: *const u16,
        show: i32,
    ) -> HINSTANCE;
}

pub const AF_INET: u32 = 2;
pub const AF_INET6: u32 = 23;
pub const TCP_TABLE_OWNER_PID_LISTENER: u32 = 3;
const NO_ERROR: u32 = 0;
const ERROR_INSUFFICIENT_BUFFER: u32 = 122;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct MIB_TCPROW_OWNER_PID {
    pub dwState: u32,
    pub dwLocalAddr: u32,
    pub dwLocalPort: u32,
    pub dwRemoteAddr: u32,
    pub dwRemotePort: u32,
    pub dwOwningPid: u32,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct MIB_TCP6ROW_OWNER_PID {
    pub ucLocalAddr: [u8; 16],
    pub dwLocalScopeId: u32,
    pub dwLocalPort: u32,
    pub ucRemoteAddr: [u8; 16],
    pub dwRemoteScopeId: u32,
    pub dwRemotePort: u32,
    pub dwState: u32,
    pub dwOwningPid: u32,
}

#[link(name = "iphlpapi")]
extern "system" {
    pub fn GetExtendedTcpTable(
        pTcpTable: *mut c_void,
        pdwSize: *mut u32,
        bOrder: i32,
        ulAf: u32,
        TableClass: u32,
        Reserved: u32,
    ) -> u32;
}

fn push_unique_pid(out: &mut Vec<u32>, pid: u32) {
    if pid > 0 && !out.contains(&pid) {
        out.push(pid);
    }
}

/// Parse a `MIB_TCPTABLE_OWNER_PID` byte buffer for listeners on `port`, with strict bounds checks.
pub fn parse_tcp4_table(bytes: &[u8], port: u16, out: &mut Vec<u32>) {
    let header = std::mem::size_of::<u32>();
    if bytes.len() < header {
        return;
    }
    let count = u32::from_ne_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    let row_size = std::mem::size_of::<MIB_TCPROW_OWNER_PID>();
    let Some(rows_bytes) = count.checked_mul(row_size) else {
        return;
    };
    let Some(total) = header.checked_add(rows_bytes) else {
        return;
    };
    if total > bytes.len() {
        return;
    }
    for i in 0..count {
        let off = header + i * row_size;
        let row = unsafe {
            std::ptr::read_unaligned(bytes.as_ptr().add(off) as *const MIB_TCPROW_OWNER_PID)
        };
        if u16::from_be(row.dwLocalPort as u16) == port {
            push_unique_pid(out, row.dwOwningPid);
        }
    }
}

/// Parse a `MIB_TCP6TABLE_OWNER_PID` byte buffer for listeners on `port`, with strict bounds checks.
pub fn parse_tcp6_table(bytes: &[u8], port: u16, out: &mut Vec<u32>) {
    let header = std::mem::size_of::<u32>();
    if bytes.len() < header {
        return;
    }
    let count = u32::from_ne_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    let row_size = std::mem::size_of::<MIB_TCP6ROW_OWNER_PID>();
    let Some(rows_bytes) = count.checked_mul(row_size) else {
        return;
    };
    let Some(total) = header.checked_add(rows_bytes) else {
        return;
    };
    if total > bytes.len() {
        return;
    }
    for i in 0..count {
        let off = header + i * row_size;
        let row = unsafe {
            std::ptr::read_unaligned(bytes.as_ptr().add(off) as *const MIB_TCP6ROW_OWNER_PID)
        };
        if u16::from_be(row.dwLocalPort as u16) == port {
            push_unique_pid(out, row.dwOwningPid);
        }
    }
}

fn fetch_tcp_table(af: u32) -> Option<Vec<u8>> {
    let mut size: u32 = 0;
    let first = unsafe {
        GetExtendedTcpTable(
            null_mut(),
            &mut size,
            0,
            af,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if first != ERROR_INSUFFICIENT_BUFFER && first != NO_ERROR {
        return None;
    }
    for _ in 0..4 {
        let len = size as usize;
        if len == 0 {
            return Some(Vec::new());
        }
        // Allocate as Vec<u32> so the buffer satisfies 4-byte alignment for the table header/rows.
        let mut buf = vec![0u32; len.div_ceil(4)];
        let ret = unsafe {
            GetExtendedTcpTable(
                buf.as_mut_ptr() as *mut c_void,
                &mut size,
                0,
                af,
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        if ret == NO_ERROR {
            let cap_bytes = buf.len() * 4;
            let actual = (size as usize).min(cap_bytes);
            let mut out = vec![0u8; actual];
            unsafe {
                std::ptr::copy_nonoverlapping(buf.as_ptr() as *const u8, out.as_mut_ptr(), actual);
            }
            return Some(out);
        }
        if ret != ERROR_INSUFFICIENT_BUFFER {
            return None;
        }
    }
    None
}

/// PIDs LISTENING on `port` across IPv4 and IPv6 via `iphlpapi!GetExtendedTcpTable`.
/// Returns `None` if neither table could be queried, letting callers fall back if desired.
pub fn tcp_listener_pids(port: u16) -> Option<Vec<u32>> {
    let mut pids = Vec::new();
    let v4 = fetch_tcp_table(AF_INET);
    if let Some(ref bytes) = v4 {
        parse_tcp4_table(bytes, port, &mut pids);
    }
    let v6 = fetch_tcp_table(AF_INET6);
    if let Some(ref bytes) = v6 {
        parse_tcp6_table(bytes, port, &mut pids);
    }
    if v4.is_none() && v6.is_none() {
        None
    } else {
        Some(pids)
    }
}

/// A NUL-terminated UTF-16 buffer, which is what every W-suffixed Win32 entry point wants.
pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Copy a string into a fixed-size UTF-16 field, always leaving it NUL-terminated.
pub fn fill(dst: &mut [u16], src: &str) {
    dst.fill(0);
    let cap = dst.len().saturating_sub(1);
    for (slot, ch) in dst.iter_mut().zip(src.encode_utf16()).take(cap) {
        *slot = ch;
    }
}

/// Open a URL (or file) with the shell's default handler.
pub fn shell_open(target: &str) {
    let verb = wide("open");
    let file = wide(target);
    unsafe {
        ShellExecuteW(
            null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            null_mut(),
            null_mut(),
            1,
        );
    }
}

/// The same, run in `cwd`, saying whether it started.
pub fn spawn_in(exe: &Path, args: &[String], cwd: &Path) -> bool {
    Command::new(exe)
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .spawn()
        .is_ok()
}

/// Launch a specific executable with arguments, detached and windowless.
pub fn shell_open_with(exe: &Path, args: &[String]) {
    let _ = Command::new(exe)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .spawn();
}

pub fn message_box(caption: &str, text: &str, kind: u32) {
    let c = wide(caption);
    let t = wide(text);
    unsafe {
        MessageBoxW(null_mut(), t.as_ptr(), c.as_ptr(), MB_OK | kind);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tcp4_table_parser_handles_bounds_and_port_endianness() {
        let mut out = Vec::new();
        // Truncated header
        parse_tcp4_table(&[1, 0], 7787, &mut out);
        assert!(out.is_empty());

        // Count claims 1 row but bytes are missing
        parse_tcp4_table(&1u32.to_ne_bytes(), 7787, &mut out);
        assert!(out.is_empty());

        // Valid table with 3 rows: match (pid 4242), duplicate (pid 4242), zero pid, other port
        let row_match = MIB_TCPROW_OWNER_PID {
            dwState: 2,
            dwLocalAddr: 0,
            dwLocalPort: u32::from(7787u16.to_be()),
            dwRemoteAddr: 0,
            dwRemotePort: 0,
            dwOwningPid: 4242,
        };
        let row_zero = MIB_TCPROW_OWNER_PID {
            dwOwningPid: 0,
            ..row_match
        };
        let row_other = MIB_TCPROW_OWNER_PID {
            dwLocalPort: u32::from(8080u16.to_be()),
            dwOwningPid: 9999,
            ..row_match
        };
        let mut buf = Vec::new();
        buf.extend_from_slice(&4u32.to_ne_bytes());
        for row in [row_match, row_match, row_zero, row_other] {
            let bytes = unsafe {
                std::slice::from_raw_parts(
                    &row as *const MIB_TCPROW_OWNER_PID as *const u8,
                    std::mem::size_of::<MIB_TCPROW_OWNER_PID>(),
                )
            };
            buf.extend_from_slice(bytes);
        }
        parse_tcp4_table(&buf, 7787, &mut out);
        assert_eq!(out, vec![4242]);
    }

    #[test]
    fn tcp6_table_parser_handles_bounds_and_port_endianness() {
        let mut out = Vec::new();
        parse_tcp6_table(&u32::MAX.to_ne_bytes(), 7787, &mut out);
        assert!(out.is_empty());

        let row_match = MIB_TCP6ROW_OWNER_PID {
            ucLocalAddr: [0; 16],
            dwLocalScopeId: 0,
            dwLocalPort: u32::from(7787u16.to_be()),
            ucRemoteAddr: [0; 16],
            dwRemoteScopeId: 0,
            dwRemotePort: 0,
            dwState: 2,
            dwOwningPid: 5150,
        };
        let mut buf = Vec::new();
        buf.extend_from_slice(&1u32.to_ne_bytes());
        let bytes = unsafe {
            std::slice::from_raw_parts(
                &row_match as *const MIB_TCP6ROW_OWNER_PID as *const u8,
                std::mem::size_of::<MIB_TCP6ROW_OWNER_PID>(),
            )
        };
        buf.extend_from_slice(bytes);
        parse_tcp6_table(&buf, 7787, &mut out);
        assert_eq!(out, vec![5150]);
    }
}
