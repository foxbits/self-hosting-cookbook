#!/bin/bash
set -euo pipefail

ENV_DIR="/etc/smart-browser"
ENV_FILE="${ENV_DIR}/smart-browser.env"
MOUNTINFO_FILE="/proc/self/mountinfo"
HOME_ROOT="/home"
HOST_UID="${STACK_UID:-1000}"
HOST_GID="${STACK_GID:-1000}"

if ! [[ "$HOST_UID" =~ ^[0-9]+$ && "$HOST_GID" =~ ^[0-9]+$ ]]; then
    echo "luna-open-terminal: invalid STACK_UID/STACK_GID (${HOST_UID}/${HOST_GID}); skipping host access setup" >&2
    HOST_UID=""
    HOST_GID=""
fi

allocate_uid() {
    local username="$1"
    local uid gid existing_home owner_uid owner_gid
    local -A used=()

    while IFS=: read -r _ _ uid gid _; do
        used["$uid"]=1
        used["$gid"]=1
    done < /etc/passwd

    while IFS=: read -r _ _ gid _; do
        used["$gid"]=1
    done < /etc/group

    for existing_home in "${HOME_ROOT}"/*; do
        if [ ! -d "$existing_home" ]; then
            continue
        fi
        if [ "$existing_home" = "${HOME_ROOT}/${username}" ]; then
            continue
        fi
        owner_uid="$(stat -c '%u' "$existing_home")"
        owner_gid="$(stat -c '%g' "$existing_home")"
        used["$owner_uid"]=1
        used["$owner_gid"]=1
    done

    for ((uid = 1000; uid <= 60000; uid++)); do
        if [ -z "${used[$uid]:-}" ]; then
            printf '%s\n' "$uid"
            return 0
        fi
    done

    return 1
}

grant_host_access() {
    local mount_point="$1"
    local owner_uid="$2"
    local owner_gid="$3"
    local access_acl default_acl setfacl_bin

    if [ -z "$HOST_UID" ]; then
        return 0
    fi

    setfacl_bin="$(command -v setfacl || true)"
    if [ -z "$setfacl_bin" ]; then
        echo "luna-open-terminal: setfacl is not installed; skipping host access for ${mount_point}" >&2
        return 0
    fi

    access_acl="u::rwX,g::rwX"
    default_acl="u::rwx,g::rwx,o::r-x"
    if [ "$HOST_UID" != "$owner_uid" ]; then
        access_acl="${access_acl},u:${owner_uid}:rwX,u:${HOST_UID}:rwX"
        default_acl="${default_acl},u:${owner_uid}:rwx,u:${HOST_UID}:rwx"
    fi
    if [ "$HOST_GID" != "$owner_gid" ]; then
        access_acl="${access_acl},g:${HOST_GID}:rwX"
        default_acl="${default_acl},g:${HOST_GID}:rwx"
    fi

    if ! sudo "$setfacl_bin" -R -P -m "$access_acl" "$mount_point"; then
        echo "luna-open-terminal: could not apply access ACL to ${mount_point}" >&2
        return 0
    fi
    if ! sudo find "$mount_point" -type d -exec "$setfacl_bin" -d -m "$default_acl" {} +; then
        echo "luna-open-terminal: could not apply default ACL to ${mount_point}" >&2
    fi
}

fix_home_mount_owners() {
    local line mount_point relative_path username home_dir
    local owner owner_uid owner_gid current_owner passwd_entry
    local -a fields

    while IFS= read -r line; do
        read -r -a fields <<< "$line"
        if [ "${#fields[@]}" -lt 5 ]; then
            continue
        fi

        mount_point="${fields[4]}"
        mount_point="${mount_point//\\040/ }"
        mount_point="${mount_point//\\011/$'\t'}"
        mount_point="${mount_point//\\012/}"
        mount_point="${mount_point//\\134/\\}"

        case "$mount_point" in
            "${HOME_ROOT}"/*/*) ;;
            *) continue ;;
        esac

        relative_path="${mount_point#"${HOME_ROOT}/"}"
        username="${relative_path%%/*}"
        if [ -z "$username" ]; then
            continue
        fi

        home_dir="${HOME_ROOT}/${username}"
        if ! owner="$(sudo stat -c '%u:%g' "$home_dir" 2>/dev/null)"; then
            continue
        fi
        owner_uid="${owner%%:*}"
        owner_gid="${owner#*:}"
        if [ "$owner_uid" = "0" ]; then
            passwd_entry="$(getent passwd "$username" || true)"
            if [ -n "$passwd_entry" ]; then
                owner_uid="$(printf '%s\n' "$passwd_entry" | cut -d: -f3)"
                owner_gid="$(printf '%s\n' "$passwd_entry" | cut -d: -f4)"
            else
                if ! owner_uid="$(allocate_uid "$username")"; then
                    echo "luna-open-terminal: could not allocate a UID for ${home_dir}; skipping ${mount_point}" >&2
                    continue
                fi
                owner_gid="$owner_uid"
            fi
            if sudo chown "${owner_uid}:${owner_gid}" "$home_dir"; then
                sudo chmod 2770 "$home_dir" || true
            else
                echo "luna-open-terminal: could not change ownership of ${home_dir}" >&2
            fi
        fi

        current_owner="$(sudo stat -c '%u:%g' "$mount_point")"
        if [ "$current_owner" != "${owner_uid}:${owner_gid}" ]; then
            if sudo chown "${owner_uid}:${owner_gid}" "$mount_point"; then
                sudo chmod u+rwx "$mount_point" || true
            else
                echo "luna-open-terminal: could not change ownership of ${mount_point}" >&2
            fi
        fi

        grant_host_access "$mount_point" "$owner_uid" "$owner_gid"
    done < "$MOUNTINFO_FILE"
}

mkdir -p "$ENV_DIR"
printf 'FIRECRAWL_API_BASE_URL=%s\nFIRECRAWL_API_KEY=%s\n' \
    "${FIRECRAWL_API_BASE_URL:-}" \
    "${FIRECRAWL_API_KEY:-}" > "$ENV_FILE"
chmod 0644 "$ENV_FILE"

fix_home_mount_owners

exec /app/entrypoint.sh "$@"
