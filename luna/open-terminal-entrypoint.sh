#!/bin/bash
set -euo pipefail

ENV_DIR="/etc/smart-browser"
ENV_FILE="${ENV_DIR}/smart-browser.env"
MOUNTINFO_FILE="/proc/self/mountinfo"
HOME_ROOT="/home"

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
        if [ ! -d "$home_dir" ]; then
            continue
        fi

        owner="$(stat -c '%u:%g' "$home_dir")"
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

        current_owner="$(stat -c '%u:%g' "$mount_point")"
        if [ "$current_owner" != "${owner_uid}:${owner_gid}" ]; then
            if sudo chown "${owner_uid}:${owner_gid}" "$mount_point"; then
                sudo chmod u+rwx "$mount_point" || true
            else
                echo "luna-open-terminal: could not change ownership of ${mount_point}" >&2
            fi
        fi
    done < "$MOUNTINFO_FILE"
}

mkdir -p "$ENV_DIR"
printf 'FIRECRAWL_API_BASE_URL=%s\nFIRECRAWL_API_KEY=%s\n' \
    "${FIRECRAWL_API_BASE_URL:-}" \
    "${FIRECRAWL_API_KEY:-}" > "$ENV_FILE"
chmod 0644 "$ENV_FILE"

fix_home_mount_owners

exec /app/entrypoint.sh "$@"
