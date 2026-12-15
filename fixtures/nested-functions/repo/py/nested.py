def outer(values):
    def inner(v):
        return v * 2

    def inner(v):
        return v * 3

    scale = lambda v: inner(v) + 1
    return [scale(v) for v in values]


class Counter:
    step = 1

    def __init__(self):
        self.count = 0

    def bump(self):
        def add(n):
            return self.count + n

        self.count = add(self.step)
        return self.count


handlers = {"start": lambda: 1, "stop-now": lambda: 0}
sorted([3, 1], key=lambda n: -n)
