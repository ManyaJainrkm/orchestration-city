class FileStore:
    def save(self, item):
        return self.write(item)

    def write(self, item):
        return item


class DbStore:
    def save(self, item):
        return item


def persist(store, item, action):
    store.save(item)
    getattr(store, action)(item)
    handlers = {"save": store.save}
    handlers[action](item)
    return eval("1 + 1")
