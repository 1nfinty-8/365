"""A minimal internal tool dispatcher. No MCP servers or devices are contacted."""
def dispatch(name, arguments, grants, store):
    if name not in grants or name != "ring_bell":
        raise PermissionError(name)
    message_id = arguments["messageId"]
    with store.db:
        if not store.db.execute("SELECT 1 FROM messages WHERE id=?", (message_id,)).fetchone():
            raise ValueError("save the message first")
        store.db.execute("INSERT OR IGNORE INTO notifications(id,state) VALUES (?,'waiting')", (message_id,))
    return {"messageId": message_id, "queued": True}
