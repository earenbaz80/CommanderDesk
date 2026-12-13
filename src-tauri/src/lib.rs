use serde::Serialize;
use std::net::{Ipv4Addr, UdpSocket};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WolDispatchResponse {
    ok: bool,
    mac: String,
    broadcast_address: String,
    port: u16,
    packet_bytes: usize,
    sent_at: u64,
}

fn parse_mac_bytes(raw: &str) -> Result<([u8; 6], String), String> {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| *c != ':' && *c != '-')
        .collect();

    if cleaned.len() != 12 || !cleaned.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid MAC address format (expected AA:BB:CC:DD:EE:FF)".to_string());
    }

    let upper = cleaned.to_ascii_uppercase();
    let mut bytes = [0u8; 6];
    let mut parts = Vec::with_capacity(6);

    for i in 0..6 {
        let slice = &upper[i * 2..i * 2 + 2];
        bytes[i] = u8::from_str_radix(slice, 16)
            .map_err(|_| "Failed to parse MAC hex octets".to_string())?;
        parts.push(slice.to_string());
    }

    Ok((bytes, parts.join(":")))
}

fn validate_broadcast_ipv4(raw: &str) -> Result<Ipv4Addr, String> {
    let addr: Ipv4Addr = raw
        .trim()
        .parse()
        .map_err(|_| "Invalid IPv4 broadcast address".to_string())?;
    let octets = addr.octets();
    let is_broadcast = addr == Ipv4Addr::new(255, 255, 255, 255);
    let is_rfc1918 = octets[0] == 10
        || (octets[0] == 172 && (16..=31).contains(&octets[1]))
        || (octets[0] == 192 && octets[1] == 168);

    if !is_broadcast && !is_rfc1918 {
        return Err(
            "Broadcast target must be 255.255.255.255 or a private LAN IPv4 address".to_string(),
        );
    }

    Ok(addr)
}

#[tauri::command]
fn send_wol_magic_packet(
    mac: String,
    broadcast_address: Option<String>,
    port: Option<u16>,
) -> Result<WolDispatchResponse, String> {
    let (mac_bytes, formatted_mac) = parse_mac_bytes(&mac)?;
    let target_ip_str = broadcast_address
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("255.255.255.255");
    let target_ip = validate_broadcast_ipv4(target_ip_str)?;
    let udp_port = port.unwrap_or(9);
    if udp_port == 0 {
        return Err("UDP port must be between 1 and 65535".to_string());
    }

    let mut packet = [0u8; 102];
    packet[..6].fill(0xFF);
    for i in 0..16 {
        let start = 6 + i * 6;
        packet[start..start + 6].copy_from_slice(&mac_bytes);
    }

    let socket = UdpSocket::bind("0.0.0.0:0")
        .map_err(|e| format!("Failed to bind local UDP socket: {e}"))?;
    socket
        .set_broadcast(true)
        .map_err(|e| format!("Failed to enable UDP broadcast: {e}"))?;
    let sent = socket
        .send_to(&packet, (target_ip, udp_port))
        .map_err(|e| format!("Failed to send Wake-on-LAN packet: {e}"))?;

    let sent_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(WolDispatchResponse {
        ok: true,
        mac: formatted_mac,
        broadcast_address: target_ip.to_string(),
        port: udp_port,
        packet_bytes: sent,
        sent_at,
    })
}

#[tauri::command]
fn get_runtime_platform() -> &'static str {
    std::env::consts::OS
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            send_wol_magic_packet,
            get_runtime_platform
        ])
        .run(tauri::generate_context!())
        .expect("error while running CommanderDesk Tauri application");
}
