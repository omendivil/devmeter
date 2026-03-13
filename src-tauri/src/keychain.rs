use security_framework::passwords::get_generic_password;
use serde::Deserialize;

#[derive(Debug, Deserialize, Clone)]
pub struct ClaudeCredentials {
    #[serde(alias = "accessToken", alias = "access_token")]
    pub access_token: String,
    #[serde(alias = "refreshToken", alias = "refresh_token")]
    pub refresh_token: Option<String>,
    #[serde(alias = "expiresAt", alias = "expires_at")]
    pub expires_at: Option<String>,
}

pub fn read_claude_credentials() -> Result<ClaudeCredentials, String> {
    let service = "Claude Code-credentials";
    let account = "";

    let bytes = get_generic_password(service, account)
        .map_err(|e| format!("Keychain read failed: {}. Is Claude Code installed and authenticated?", e))?;

    let json_str = String::from_utf8(bytes.to_vec())
        .map_err(|e| format!("Failed to decode keychain data: {}", e))?;

    serde_json::from_str::<ClaudeCredentials>(&json_str)
        .map_err(|e| format!("Failed to parse credentials JSON: {}. Raw length: {} bytes", e, json_str.len()))
}
