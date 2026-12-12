import truststore

# HTTPS through the OS trust store: uv-managed Python does not find the CA bundle on every system (NixOS).
truststore.inject_into_ssl()
