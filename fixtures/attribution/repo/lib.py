def total(values):
    result = 0
    for v in values:
        result += v
    return result


def summed(items):
    acc = 0
    for item in items:
        acc += item
    return acc


class Tool:
    def weather(self, city):
        return city

    def analyze(self, log):
        return log
