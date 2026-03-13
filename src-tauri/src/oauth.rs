use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct QuotaWindow {
    pub utilization: Option<f64>,
    pub resets_at: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct UsageResponse {
    pub five_hour: Option<QuotaWindow>,
    pub seven_day: Option<QuotaWindow>,
    pub seven_day_opus: Option<QuotaWindow>,
    pub seven_day_sonnet: Option<QuotaWindow>,
    pub extra_usage: Option<serde_json::Value>,
}

pub async fn fetch_usage(access_token: &str) -> Result<UsageResponse, String> {
    let client = reqwest::Client::new();
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {}", access_token))
            .map_err(|e| format!("Invalid token format: {}", e))?,
    );
    headers.insert("anthropic-beta", HeaderValue::from_static("oauth-2025-04-20"));

    let response = client
        .get("https://api.anthropic.com/api/oauth/usage")
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    let status = response.status();
    if status == 429 {
        return Err("RATE_LIMITED".to_string());
    }
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("API error {}: {}", status, body));
    }

    response.json::<UsageResponse>().await
        .map_err(|e| format!("Failed to parse usage response: {}", e))
}

#[derive(Debug, Deserialize)]
struct TokenRefreshResponse {
    access_token: String,
}

pub async fn refresh_access_token(refresh_token: &str) -> Result<String, String> {
    let client = reqwest::Client::new();
    let response = client
        .post("https://api.anthropic.com/api/oauth/token")
        .form(&[("grant_type", "refresh_token"), ("refresh_token", refresh_token)])
        .send()
        .await
        .map_err(|e| format!("Token refresh network error: {}", e))?;

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("Token refresh failed {}: {}", status, body));
    }

    let token_resp: TokenRefreshResponse = response.json().await
        .map_err(|e| format!("Failed to parse refresh response: {}", e))?;
    Ok(token_resp.access_token)
}

pub async fn fetch_usage_with_refresh(
    access_token: &str,
    refresh_token: Option<&str>,
) -> Result<(UsageResponse, Option<String>), String> {
    match fetch_usage(access_token).await {
        Ok(usage) => Ok((usage, None)),
        Err(e) if e.contains("401") || e.contains("403") => {
            let refresh = refresh_token
                .ok_or("Access token expired and no refresh token available".to_string())?;
            let new_token = refresh_access_token(refresh).await?;
            let usage = fetch_usage(&new_token).await?;
            Ok((usage, Some(new_token)))
        }
        Err(e) => Err(e),
    }
}
