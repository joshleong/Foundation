//! The LocalSend protocol v2.2 bodies (github.com/localsend/protocol), field names exactly as there.

use std::collections::HashMap;
use std::fmt;
use std::net::Ipv4Addr;

use serde::de::{MapAccess, Visitor};
use serde::ser::SerializeMap;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::DeviceType;

/// The `version` LocalSend apps send today; the spec's examples say "2.0" and any 2.x is read alike.
pub const PROTOCOL_VERSION: &str = "2.1";
pub const DEFAULT_PORT: u16 = 53317;
pub const MULTICAST_GROUP: Ipv4Addr = Ipv4Addr::new(224, 0, 0, 167);
pub const MULTICAST_PORT: u16 = 53317;

pub const REGISTER: &str = "/api/localsend/v2/register";
pub const INFO: &str = "/api/localsend/v2/info";
pub const PREPARE_UPLOAD: &str = "/api/localsend/v2/prepare-upload";
pub const UPLOAD: &str = "/api/localsend/v2/upload";
pub const CANCEL: &str = "/api/localsend/v2/cancel";

fn default_version() -> String {
    "2.0".into()
}

/// The announcement, the register request and reply, and `info` in prepare-upload.
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InfoDto {
    #[serde(default)]
    pub alias: String,
    #[serde(default = "default_version")]
    pub version: String,
    #[serde(default)]
    pub device_model: Option<String>,
    #[serde(default)]
    pub device_type: Option<DeviceType>,
    #[serde(default)]
    pub fingerprint: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub protocol: Option<String>,
    #[serde(default)]
    pub download: bool,
    /// Multicast only. Older LocalSend versions called it `announcement`.
    #[serde(
        default,
        alias = "announcement",
        skip_serializing_if = "Option::is_none"
    )]
    pub announce: Option<bool>,
    /// Ours: the Foundation engine's version. LocalSend ignores fields it doesn't know.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub foundation: Option<String>,
}

impl InfoDto {
    /// False for a device whose server speaks plain http (encryption off in LocalSend).
    pub fn is_https(&self) -> bool {
        !matches!(self.protocol.as_deref(), Some(p) if p.eq_ignore_ascii_case("http"))
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileDto {
    pub id: String,
    pub file_name: String,
    pub size: u64,
    #[serde(default = "octet_stream")]
    pub file_type: String,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub preview: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metadata: Option<serde_json::Value>,
}

fn octet_stream() -> String {
    "application/octet-stream".into()
}

impl FileDto {
    /// A message: text/plain with its words in `preview`; it needs no upload.
    pub fn is_text(&self) -> bool {
        self.preview.is_some()
            && self
                .file_type
                .to_ascii_lowercase()
                .starts_with("text/plain")
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct PrepareUploadDto {
    pub info: InfoDto,
    /// Kept in the sender's order (on the wire, a JSON object keyed by file id).
    #[serde(serialize_with = "ser_files", deserialize_with = "de_files")]
    pub files: Vec<(String, FileDto)>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PrepareUploadReply {
    pub session_id: String,
    pub files: HashMap<String, String>,
}

fn ser_files<S: Serializer>(files: &[(String, FileDto)], s: S) -> Result<S::Ok, S::Error> {
    let mut m = s.serialize_map(Some(files.len()))?;
    for (k, v) in files {
        m.serialize_entry(k, v)?;
    }
    m.end()
}

fn de_files<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<(String, FileDto)>, D::Error> {
    struct Files;
    impl<'de> Visitor<'de> for Files {
        type Value = Vec<(String, FileDto)>;
        fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
            f.write_str("a map of file id to file")
        }
        fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
            let mut out: Vec<(String, FileDto)> = Vec::new();
            while let Some((k, v)) = map.next_entry::<String, FileDto>()? {
                if out.iter().any(|(id, _)| *id == k) {
                    return Err(serde::de::Error::custom("duplicate file id"));
                }
                out.push((k, v));
            }
            Ok(out)
        }
    }
    d.deserialize_map(Files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stock_localsend_prepare_upload_parses() {
        // The spec's example (section 4.1), comments taken out.
        let body = r#"{
          "info": {
            "alias": "Nice Orange", "version": "2.0", "deviceModel": "Samsung", "deviceType": "mobile",
            "fingerprint": "random string", "port": 53317, "protocol": "https", "download": true
          },
          "files": {
            "some file id": {
              "id": "some file id", "fileName": "my image.png", "size": 324242, "fileType": "image/jpeg",
              "sha256": "*sha256 hash*", "preview": "*preview data*",
              "metadata": { "modified": "2021-01-01T12:34:56Z", "accessed": "2021-01-01T12:34:56Z" }
            },
            "another file id": {
              "id": "another file id", "fileName": "another image.jpg", "size": 1234,
              "fileType": "image/jpeg", "sha256": "*sha256 hash*", "preview": "*preview data*"
            }
          }
        }"#;
        let dto: PrepareUploadDto = serde_json::from_str(body).unwrap();
        assert_eq!(dto.info.alias, "Nice Orange");
        assert_eq!(dto.info.device_type, Some(DeviceType::Mobile));
        assert_eq!(dto.info.port, Some(53317));
        assert!(dto.info.is_https());
        assert!(dto.info.download);
        assert_eq!(dto.files.len(), 2);
        assert_eq!(dto.files[0].0, "some file id");
        assert_eq!(dto.files[0].1.file_name, "my image.png");
        assert_eq!(dto.files[0].1.size, 324242);
        assert!(!dto.files[0].1.is_text());
        assert_eq!(dto.files[1].0, "another file id");
    }

    #[test]
    fn lenient_info() {
        let dto: InfoDto = serde_json::from_str(
            r#"{"alias":"A","version":"2.1","deviceModel":null,"deviceType":"toaster","fingerprint":"f","protocol":"http","announcement":true}"#,
        )
        .unwrap();
        assert_eq!(dto.device_type, Some(DeviceType::Desktop));
        assert_eq!(dto.announce, Some(true));
        assert!(!dto.is_https());
        let dto: InfoDto = serde_json::from_str(r#"{"alias":"A","deviceType":null}"#).unwrap();
        assert_eq!(dto.device_type, None);
    }

    #[test]
    fn duplicate_ids_refused() {
        let body = r#"{"info":{"alias":"x"},"files":{"a":{"id":"a","fileName":"a","size":1},"a":{"id":"a","fileName":"b","size":1}}}"#;
        assert!(serde_json::from_str::<PrepareUploadDto>(body).is_err());
    }
}
