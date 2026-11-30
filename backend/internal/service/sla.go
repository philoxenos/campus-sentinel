package service

import (
	"time"
)

// AddWorkingDays computes the target SLA due date skipping Saturdays and Sundays (PMP 5.10 / 6.8).
func AddWorkingDays(start time.Time, workingDays int) time.Time {
	cur := start
	added := 0
	for added < workingDays {
		cur = cur.AddDate(0, 0, 1)
		if cur.Weekday() != time.Saturday && cur.Weekday() != time.Sunday {
			added++
		}
	}
	return cur
}

// WorkingDaysBetween returns the signed working-day delta from `from` to `to`.
func WorkingDaysBetween(from, to time.Time) int {
	if to.Equal(from) {
		return 0
	}
	sign := 1
	start, end := from, to
	if to.Before(from) {
		sign = -1
		start, end = to, from
	}
	count := 0
	cur := start
	for cur.Before(end) {
		cur = cur.AddDate(0, 0, 1)
		if cur.Weekday() != time.Saturday && cur.Weekday() != time.Sunday {
			count++
		}
	}
	return sign * count
}
